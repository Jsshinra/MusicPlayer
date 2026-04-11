import { app, BrowserWindow, protocol } from 'electron'
import { join } from 'node:path'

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
      webSecurity: false, // permite cargar file:// desde el renderer
    },
  })

  // En modo desarrollo, Vite inyecta una variable VITE_DEV_SERVER_URL en process.env
  if (process.env.VITE_DEV_SERVER_URL) {
    win.loadURL(process.env.VITE_DEV_SERVER_URL)
    // win.webContents.openDevTools()
  } else {
    // produccion
    win.loadFile(join(process.env.DIST!, 'index.html'))
  }
}

// Registrar protocolo antes de que la app esté lista
app.whenReady().then(() => {
  // Manejador para carga de archivos locales
  // Nota: registerFileProtocol es legacy, pero lo usamos como pide la solución sugerida
  protocol.registerFileProtocol('file', (request, callback) => {
    const url = request.url.replace('file:///', '')
    const path = decodeURIComponent(url)
    try {
      return callback({ path })
    } catch (error) {
      console.error('Failed to register protocol', error)
    }
  })

  createWindow()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
    win = null
  }
})
