import { app, BrowserWindow, dialog, globalShortcut, ipcMain, Menu, nativeImage, protocol, shell, Tray } from 'electron'
import { autoUpdater } from 'electron-updater'
import { fileURLToPath } from 'node:url'
import { extname, join, resolve } from 'node:path'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, watch, writeFileSync } from 'node:fs'
import {
  startDownload,
  cancelDownload,
  checkDependencies,
  searchYoutube,
  searchYoutubePlaylists,
  searchAlbumTracklist,
  startSpotifyDownload,
  startBatchUrlDownload,
} from './downloader'
import { startMixDownload, cancelMix } from './mix-handler'
import { getRadioMixIds, resolveSeedYoutubeId, downloadRadioTrack, cancelRadio } from './radio-handler'
import { scrapeSpotifyPlaylist } from './spotify-scraper'
import { pickAndImportFiles, importFromPath, pickAndSavePlaylistCover, getMusicAppDir, setCustomMusicDir, readYoutubeId, writeAlbumTag, getDominantColor } from './library-handler'
import { startShareServer, stopShareServer, getShareStatus } from './wifi-share-handler'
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
  setDiscordView,
  setOnReconnect,
  destroyDiscord,
} from './discord-handler'
import type { DiscordTrack } from './discord-handler'

process.env.DIST = join(__dirname, '../dist')
process.env.VITE_PUBLIC = app.isPackaged ? process.env.DIST : join(process.env.DIST!, '../public')

// Suppress EPIPE errors from Discord IPC socket — they're handled via the 'error'/'disconnected' events
process.on('uncaughtException', (err) => {
  if ((err as NodeJS.ErrnoException).code === 'EPIPE') return
  throw err
})

let win: BrowserWindow | null = null
let miniWin: BrowserWindow | null = null
let tray: Tray | null = null
let isQuitting = false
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
    // Atomic write: write to a temp file then rename over the real one.
    // rename is atomic on the filesystem, so a crash mid-write can never
    // leave a truncated/corrupt app-store.json (which would parse as {} and
    // wipe the persisted store on next launch).
    const target = getStoreFile()
    const tmp = `${target}.tmp`
    writeFileSync(tmp, JSON.stringify(data), 'utf8')
    renameSync(tmp, target)
  } catch (err) {
    console.error('[store] write failed:', err)
  }
}

ipcMain.on('shell:open-external', (_event, url: string) => {
  void shell.openExternal(url)
})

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

function createTray() {
  const iconPath = app.isPackaged
    ? join(process.resourcesPath, 'icon.ico')
    : join(__dirname, '../build/icon.ico')
  const icon = nativeImage.createFromPath(iconPath)
  tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon)
  tray.setToolTip('Lumen')

  const menu = Menu.buildFromTemplate([
    {
      label: 'Mostrar Lumen',
      click: () => { win?.show(); win?.focus() },
    },
    { type: 'separator' },
    {
      label: 'Play / Pausa',
      click: () => win?.webContents.send('media:play-pause'),
    },
    {
      label: 'Siguiente',
      click: () => win?.webContents.send('media:next'),
    },
    {
      label: 'Anterior',
      click: () => win?.webContents.send('media:previous'),
    },
    { type: 'separator' },
    {
      label: 'Salir',
      click: () => { isQuitting = true; app.quit() },
    },
  ])

  tray.setContextMenu(menu)
  tray.on('double-click', () => { win?.show(); win?.focus() })
}

function restartMusicDirWatcher(dir: string) {
  musicDirWatcher?.close()
  musicDirWatcher = watch(dir, (eventType, filename) => {
    if (eventType !== 'rename' || !filename) return
    const fullPath = join(dir, filename)
    if (!existsSync(fullPath)) {
      win?.webContents.send('library:file-deleted', { filePath: fullPath })
    }
  })
}

function createWindow() {
  win = new BrowserWindow({
    title: 'Lumen',
    width: 1024,
    height: 768,
    icon: join(__dirname, '../build/icon.ico'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: false,
      backgroundThrottling: false,
    },
  })

  if (process.env.VITE_DEV_SERVER_URL) {
    win.loadURL(process.env.VITE_DEV_SERVER_URL)
  } else {
    win.loadFile(join(process.env.DIST!, 'index.html'))
  }

  restartMusicDirWatcher(getMusicAppDir())

  // Minimize to tray on close instead of quitting
  win.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault()
      win?.hide()
    }
  })
}

// ── Mini player window ────────────────────────────────────────────────────────

function createMiniWindow() {
  if (miniWin && !miniWin.isDestroyed()) {
    miniWin.focus()
    return
  }
  miniWin = new BrowserWindow({
    width: 320,
    height: 88,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: true,
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: false,
    },
  })

  if (process.env.VITE_DEV_SERVER_URL) {
    miniWin.loadURL(`${process.env.VITE_DEV_SERVER_URL}?mini=1`)
  } else {
    miniWin.loadFile(join(process.env.DIST!, 'index.html'), { query: { mini: '1' } })
  }

  miniWin.on('closed', () => {
    miniWin = null
    win?.show()
    win?.webContents.send('mini-player:closed')
  })
}

ipcMain.on('mini-player:open', () => {
  createMiniWindow()
  win?.hide()
})

ipcMain.on('mini-player:close', () => {
  miniWin?.close()
  miniWin = null
  win?.show()
})

ipcMain.on('mini-player:state', (_e, state: unknown) => {
  if (miniWin && !miniWin.isDestroyed()) {
    miniWin.webContents.send('mini-player:state', state)
  }
})

ipcMain.on('mini-player:command', (_e, cmd: unknown) => {
  if ((cmd as { type: string }).type === 'show-main') {
    miniWin?.close()
    return
  }
  win?.webContents.send('mini-player:command', cmd)
})

// ── Library & download IPC handlers ──────────────────────────────────────────

ipcMain.handle('library:get-music-dir', () => getMusicAppDir())

ipcMain.handle('library:pick-music-dir', async (): Promise<{ newDir: string; oldDir: string } | null> => {
  const oldDir = getMusicAppDir()
  const { filePaths, canceled } = await dialog.showOpenDialog({
    title: 'Seleccionar carpeta de música',
    properties: ['openDirectory', 'createDirectory'],
  })
  if (canceled || filePaths.length === 0) return null
  const chosen = filePaths[0]
  const store = readStoreSync()
  store['music-dir'] = chosen
  writeStoreSync(store)
  setCustomMusicDir(chosen)
  restartMusicDirWatcher(chosen)
  return { newDir: chosen, oldDir }
})

ipcMain.handle('library:reset-music-dir', (): { newDir: string; oldDir: string } => {
  const oldDir = getMusicAppDir()
  const store = readStoreSync()
  delete store['music-dir']
  writeStoreSync(store)
  setCustomMusicDir(null)
  const newDir = getMusicAppDir()
  restartMusicDirWatcher(newDir)
  return { newDir, oldDir }
})

ipcMain.handle('library:pick-files', () => pickAndImportFiles())
ipcMain.handle('library:import-from-path', (_e, filePath: string) => importFromPath(filePath))
ipcMain.handle('library:write-album-tag', (_e, filePath: string, album: string) => writeAlbumTag(filePath, album))
ipcMain.handle('library:read-youtube-id', (_e, filePath: string) => readYoutubeId(filePath))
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
ipcMain.handle('library:get-dominant-color', (_e, artworkUrl: string): string | null => {
  try { return getDominantColor(fileURLToPath(artworkUrl)) } catch { return null }
})
ipcMain.handle('playlist:pick-cover', () => pickAndSavePlaylistCover())

// ── WiFi share ──────────────────────────────────────────────────────────────
ipcMain.handle('wifi-share:start', async () => {
  return await startShareServer()
})
ipcMain.handle('wifi-share:stop', async () => {
  await stopShareServer()
})
ipcMain.handle('wifi-share:status', () => getShareStatus())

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

ipcMain.handle('download:search-playlists', (_e, { query, count }: { query: string; count: number }) =>
  searchYoutubePlaylists(query, count)
)

ipcMain.handle('download:get-music-dir', () => getMusicAppDir())

ipcMain.handle('download:search-album-tracklist', (_e, { artist, album }: { artist: string; album: string }) =>
  searchAlbumTracklist(artist, album)
)

ipcMain.on('download:start', async (_event, { url, outputDir }: { url: string; outputDir: string }) => {
  if (!win) return
  try { mkdirSync(outputDir, { recursive: true }) } catch { /* already exists */ }
  await startDownload({ url, outputDir }, win)
})

ipcMain.on('download:start-batch-urls', (_event, { urls, outputDir }: { urls: string[]; outputDir: string }) => {
  if (!win) return
  try { mkdirSync(outputDir, { recursive: true }) } catch { /* already exists */ }
  startBatchUrlDownload(urls, outputDir, win)
})

ipcMain.on('download:cancel', () => cancelDownload())

// ── Mix (YouTube Radio) ───────────────────────────────────────────────────────

ipcMain.on('mix:start', (_e, { videoId, outputDir, knownIds }: { videoId: string; outputDir: string; knownIds: string[] }) => {
  if (!win) return
  try { mkdirSync(outputDir, { recursive: true }) } catch { /* already exists */ }
  void startMixDownload(videoId, outputDir, win, knownIds)
})

ipcMain.on('mix:cancel', () => cancelMix())

// ── Radio ─────────────────────────────────────────────────────────────────────

ipcMain.handle('radio:resolve-seed', (_e, { title, artist }: { title: string; artist: string }) =>
  resolveSeedYoutubeId(title, artist)
)

ipcMain.handle('radio:get-mix-ids', (_e, { seedId }: { seedId: string }) =>
  getRadioMixIds(seedId)
)

ipcMain.on('radio:download-track', (_e, { videoId, outputDir }: { videoId: string; outputDir: string }) => {
  if (!win) return
  try { mkdirSync(outputDir, { recursive: true }) } catch { /* already exists */ }
  void downloadRadioTrack(videoId, outputDir, win)
})

ipcMain.on('radio:cancel', () => cancelRadio())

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

ipcMain.on('discord:set-view', (_e, { view, playlistName }: { view: string; playlistName?: string }) => {
  setDiscordView(view, playlistName)
})

setOnReconnect(() => {
  win?.webContents.send('discord:reconnected')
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
    win?.webContents.send('updater:error', err.message)
  })

  autoUpdater.checkForUpdates().catch(() => {/* sin conexión — ignorar */})
}

ipcMain.on('updater:install', () => {
  autoUpdater.quitAndInstall()
})

// ── App lifecycle ─────────────────────────────────────────────────────────────

app.whenReady().then(() => {
  Menu.setApplicationMenu(null)

  // Restore custom music dir from store if set
  const savedMusicDir = readStoreSync()['music-dir']
  if (savedMusicDir) setCustomMusicDir(savedMusicDir)

  initWhisperCache(app.getPath('userData'))

  protocol.registerFileProtocol('file', (request, callback) => {
    const url = request.url.replace('file:///', '')
    const path = decodeURIComponent(url)
    try { return callback({ path }) } catch (error) {
      console.error('Failed to register protocol', error)
    }
  })

  createWindow()
  void initDiscord()
  createTray()
  initAutoUpdater()
})

app.on('before-quit', () => {
  isQuitting = true
  cancelDownload()
  cancelRadio()
  destroyDiscord()
  musicDirWatcher?.close()
  globalShortcut.unregisterAll()
  tray?.destroy()
  void stopShareServer()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
    win = null
  }
})
