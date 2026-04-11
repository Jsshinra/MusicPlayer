import { app, BrowserWindow, ipcMain, protocol } from 'electron'
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import {
  startDownload,
  cancelDownload,
  checkDependencies,
} from './downloader'
import { pickAndImportFiles, importFromPath } from './library-handler'

process.env.DIST = join(__dirname, '../dist')
process.env.VITE_PUBLIC = app.isPackaged ? process.env.DIST : join(process.env.DIST!, '../public')

let win: BrowserWindow | null = null

function createWindow() {
  win = new BrowserWindow({
    width: 1024,
    height: 768,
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
}

// ── IPC handlers ─────────────────────────────────────────────────────────────

ipcMain.handle('library:pick-files', () => pickAndImportFiles())
ipcMain.handle('library:import-from-path', (_e, filePath: string) => importFromPath(filePath))

ipcMain.handle('download:check-deps', () => checkDependencies())

ipcMain.handle('download:get-music-dir', () =>
  join(app.getPath('music'), 'MusicApp')
)

ipcMain.on('download:start', (_event, { url, outputDir }: { url: string; outputDir: string }) => {
  if (!win) return
  // Ensure output directory exists
  try { mkdirSync(outputDir, { recursive: true }) } catch { /* already exists */ }
  startDownload({ url, outputDir }, win)
})

ipcMain.on('download:cancel', () => cancelDownload())

// ── App lifecycle ─────────────────────────────────────────────────────────────

app.whenReady().then(() => {
  protocol.registerFileProtocol('file', (request, callback) => {
    const url = request.url.replace('file:///', '')
    const path = decodeURIComponent(url)
    try { return callback({ path }) } catch (error) {
      console.error('Failed to register protocol', error)
    }
  })

  createWindow()
})

app.on('before-quit', () => cancelDownload())

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
    win = null
  }
})
