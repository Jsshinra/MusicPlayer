import { app, BrowserWindow, globalShortcut, ipcMain, protocol } from 'electron'
import { autoUpdater } from 'electron-updater'
import { extname, join, resolve } from 'node:path'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, watch, writeFileSync } from 'node:fs'
import {
  startDownload,
  cancelDownload,
  checkDependencies,
  searchYoutube,
  startSpotifyDownload,
} from './downloader'
import { scrapeSpotifyPlaylist } from './spotify-scraper'
import { pickAndImportFiles, importFromPath, pickAndSavePlaylistCover, getMusicAppDir } from './library-handler'
import {
  initWhisperCache,
  loadWhisper,
  transcribeAudio,
  isWhisperLoaded,
} from './whisper-handler'
import {
  initDiscord,
  updateDiscordActivity,
  setDiscordEnabled,
  destroyDiscord,
} from './discord-handler'
import type { DiscordTrack } from './discord-handler'

process.env.DIST = join(__dirname, '../dist')
process.env.VITE_PUBLIC = app.isPackaged ? process.env.DIST : join(process.env.DIST!, '../public')

let win: BrowserWindow | null = null
let musicDirWatcher: ReturnType<typeof watch> | null = null

// ── Synchronous file-based store ──────────────────────────────────────────────
// Called lazily so app.getPath('userData') is always ready
function getStoreFile(): string {
  return join(app.getPath('userData'), 'app-store.json')
}

function readStoreSync(): Record<string, string> {
  try {
    return JSON.parse(readFileSync(getStoreFile(), 'utf8')) as Record<string, string>
  } catch {
    return {}
  }
}

function writeStoreSync(data: Record<string, string>): void {
  try {
    mkdirSync(app.getPath('userData'), { recursive: true })
    writeFileSync(getStoreFile(), JSON.stringify(data), 'utf8')
  } catch (err) {
    console.error('[store] write failed:', err)
  }
}

// Synchronous IPC — renderer calls sendSync, main sets event.returnValue
ipcMain.on('store:get', (event, key: string) => {
  event.returnValue = readStoreSync()[key] ?? null
})

ipcMain.on('store:set', (event, key: string, value: string) => {
  const store = readStoreSync()
  store[key] = value
  writeStoreSync(store)
  event.returnValue = null
})

ipcMain.on('store:remove', (event, key: string) => {
  const store = readStoreSync()
  delete store[key]
  writeStoreSync(store)
  event.returnValue = null
})

// ── Window ────────────────────────────────────────────────────────────────────

function createWindow() {
  win = new BrowserWindow({
    title: 'Lumen',
    width: 1024,
    height: 768,
    icon: join(__dirname, '../build/icon.ico'),
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: false,
    },
  })

  if (process.env.VITE_DEV_SERVER_URL) {
    win.loadURL(process.env.VITE_DEV_SERVER_URL)
  } else {
    win.loadFile(join(process.env.DIST!, 'index.html'))
  }

  // Watch MusicApp folder — notify renderer when a file is deleted
  const musicDir = getMusicAppDir()
  musicDirWatcher = watch(musicDir, (eventType, filename) => {
    if (eventType !== 'rename' || !filename) return
    const fullPath = join(musicDir, filename)
    if (!existsSync(fullPath)) {
      win?.webContents.send('library:file-deleted', { filePath: fullPath })
    }
  })
}

// ── Library & download IPC handlers ──────────────────────────────────────────

ipcMain.handle('library:pick-files', () => pickAndImportFiles())
ipcMain.handle('library:import-from-path', (_e, filePath: string) => importFromPath(filePath))
ipcMain.handle('library:check-paths', (_e, paths: string[]): string[] =>
  paths.filter((p) => !existsSync(p))
)
ipcMain.handle('library:scan-music-dir', (): string[] => {
  const AUDIO_EXTS = new Set(['.mp3', '.wav', '.ogg', '.m4a', '.flac', '.aac', '.webm'])
  const dir = getMusicAppDir()
  return readdirSync(dir)
    .filter((f) => AUDIO_EXTS.has(extname(f).toLowerCase()))
    .map((f) => join(dir, f))
})
ipcMain.handle('library:delete-file', (_e, filePath: string): void => {
  // Only delete files that live inside the MusicApp folder as a safety guard
  const musicDir = getMusicAppDir()
  if (!resolve(filePath).toLowerCase().startsWith(resolve(musicDir).toLowerCase())) return
  try { rmSync(filePath, { force: true }) } catch { /* already gone */ }
})
ipcMain.handle('playlist:pick-cover', () => pickAndSavePlaylistCover())

ipcMain.handle('whisper:is-loaded', () => isWhisperLoaded())

ipcMain.handle('whisper:load', async () => {
  if (!win) return
  await loadWhisper((data) => win?.webContents.send('whisper:progress', data))
})

ipcMain.handle('whisper:transcribe', async (_e, { audioData, language }: { audioData: number[]; language: string }) =>
  transcribeAudio(audioData, language)
)

ipcMain.handle('download:check-deps', () => checkDependencies())

ipcMain.handle('download:search', (_e, { query, count }: { query: string; count: number }) =>
  searchYoutube(query, count)
)

ipcMain.handle('download:get-music-dir', () =>
  join(app.getPath('music'), 'MusicApp')
)

ipcMain.on('download:start', async (_event, { url, outputDir }: { url: string; outputDir: string }) => {
  if (!win) return
  try { mkdirSync(outputDir, { recursive: true }) } catch { /* already exists */ }
  await startDownload({ url, outputDir }, win)
})

ipcMain.on('download:cancel', () => cancelDownload())

ipcMain.handle('spotify:scrape-playlist', (_e, url: string) =>
  scrapeSpotifyPlaylist(url)
)

ipcMain.on('download:start-spotify', (_event, { tracks, outputDir }: { tracks: Array<{ title: string; artist: string }>; outputDir: string }) => {
  if (!win) return
  try { mkdirSync(outputDir, { recursive: true }) } catch { /* already exists */ }
  startSpotifyDownload(tracks, outputDir, win)
})

// ── Voice search global shortcut ─────────────────────────────────────────────

let voiceShortcutKey: string | null = null

function registerVoiceShortcut(key: string): void {
  if (voiceShortcutKey) {
    try { globalShortcut.unregister(voiceShortcutKey) } catch {}
    voiceShortcutKey = null
  }
  if (!key) return
  try {
    const ok = globalShortcut.register(key, () => {
      win?.webContents.send('voice:trigger')
    })
    if (ok) voiceShortcutKey = key
  } catch { /* invalid accelerator — ignore */ }
}

ipcMain.on('voice:register-shortcut', (_e, key: string) => registerVoiceShortcut(key))
ipcMain.on('voice:unregister-shortcut', () => {
  if (voiceShortcutKey) {
    try { globalShortcut.unregister(voiceShortcutKey) } catch {}
    voiceShortcutKey = null
  }
})

// ── Discord Rich Presence ─────────────────────────────────────────────────────

ipcMain.on('discord:update', (_e, { track, playing }: { track: DiscordTrack | null; playing: boolean }) => {
  void updateDiscordActivity(track, playing)
})

ipcMain.on('discord:set-enabled', (_e, value: boolean) => {
  setDiscordEnabled(value)
})

// ── Auto-updater ──────────────────────────────────────────────────────────────

function initAutoUpdater() {
  if (!app.isPackaged) return // solo en la app instalada, no en dev

  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true

  autoUpdater.on('update-available', () => {
    win?.webContents.send('updater:update-available')
  })

  autoUpdater.on('update-downloaded', () => {
    win?.webContents.send('updater:update-downloaded')
  })

  autoUpdater.on('error', (err) => {
    console.error('[updater] error:', err.message)
  })

  autoUpdater.checkForUpdates().catch(() => {/* sin conexión — ignorar */})
}

ipcMain.on('updater:install', () => {
  autoUpdater.quitAndInstall()
})

// ── App lifecycle ─────────────────────────────────────────────────────────────

app.whenReady().then(() => {
  initWhisperCache(app.getPath('userData'))
  void initDiscord()

  protocol.registerFileProtocol('file', (request, callback) => {
    const url = request.url.replace('file:///', '')
    const path = decodeURIComponent(url)
    try { return callback({ path }) } catch (error) {
      console.error('Failed to register protocol', error)
    }
  })

  createWindow()
  initAutoUpdater()

  // ── Media key global shortcuts ────────────────────────────────────────────
  globalShortcut.register('MediaPlayPause', () => win?.webContents.send('media:play-pause'))
  globalShortcut.register('MediaNextTrack',  () => win?.webContents.send('media:next'))
  globalShortcut.register('MediaPreviousTrack', () => win?.webContents.send('media:previous'))
  globalShortcut.register('MediaStop', () => win?.webContents.send('media:pause'))
})

app.on('before-quit', () => {
  cancelDownload()
  destroyDiscord()
  musicDirWatcher?.close()
  globalShortcut.unregisterAll()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
    win = null
  }
})
