import { app, BrowserWindow } from 'electron'
import { spawn, execSync, ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

// ── Windows PATH from registry (no PowerShell quoting issues) ─────────────────

function getWindowsFullPath(): string {
  if (process.platform !== 'win32') return process.env.PATH ?? ''
  try {
    const machine = execSync(
      'reg query "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment" /v Path',
      { encoding: 'utf8', timeout: 3000 }
    ).match(/Path\s+REG_(?:EXPAND_)?SZ\s+(.+)/i)?.[1]?.trim() ?? ''

    const user = execSync(
      'reg query "HKCU\\Environment" /v Path',
      { encoding: 'utf8', timeout: 3000 }
    ).match(/Path\s+REG_(?:EXPAND_)?SZ\s+(.+)/i)?.[1]?.trim() ?? ''

    return `${machine};${user}`
  } catch {
    return process.env.PATH ?? ''
  }
}

function findInPath(bin: string, pathString: string): string | null {
  for (const dir of pathString.split(';')) {
    const candidate = join(dir.trim(), `${bin}.exe`)
    if (existsSync(candidate)) return candidate
  }
  return null
}

// ── Binary resolution ─────────────────────────────────────────────────────────

function resolveBin(name: string): string {
  if (app.isPackaged) {
    const bundled = join(process.resourcesPath, 'bin', name + (process.platform === 'win32' ? '.exe' : ''))
    if (existsSync(bundled)) return bundled
  }
  if (process.platform !== 'win32') return name

  // Check common install locations first (fast, no subprocess)
  const home = process.env.USERPROFILE ?? process.env.HOME ?? ''
  const candidates = [
    join(home, 'AppData', 'Local', 'Microsoft', 'WinGet', 'Links', `${name}.exe`),
    join(home, 'AppData', 'Local', 'Programs', name, `${name}.exe`),
    join('C:\\', 'ProgramData', 'chocolatey', 'bin', `${name}.exe`),
    join('C:\\', 'ffmpeg', 'bin', `${name}.exe`),
  ]
  const found = candidates.find(existsSync)
  if (found) return found

  // Search in fresh PATH from registry
  const fullPath = getWindowsFullPath()
  return findInPath(name, fullPath) ?? name
}

export function getYtdlpPath() { return resolveBin('yt-dlp') }
export function getFfmpegPath() { return resolveBin('ffmpeg') }

// ── Availability check ────────────────────────────────────────────────────────

function checkBinWindows(bin: string): Promise<boolean> {
  return new Promise((resolve) => {
    const home = process.env.USERPROFILE ?? process.env.HOME ?? ''
    const commonPaths = [
      join(home, 'AppData', 'Local', 'Microsoft', 'WinGet', 'Links', `${bin}.exe`),
      join(home, 'AppData', 'Local', 'Programs', bin, `${bin}.exe`),
      join('C:\\', 'ProgramData', 'chocolatey', 'bin', `${bin}.exe`),
      join('C:\\', 'ffmpeg', 'bin', `${bin}.exe`),
    ]
    if (commonPaths.some(existsSync)) { resolve(true); return }

    // Search registry PATH
    try {
      const fullPath = getWindowsFullPath()
      resolve(findInPath(bin, fullPath) !== null)
    } catch {
      resolve(false)
    }
  })
}

function checkBin(bin: string): Promise<boolean> {
  if (process.platform === 'win32') return checkBinWindows(bin)
  return new Promise((resolve) => {
    const proc = spawn('which', [bin], { shell: false })
    proc.on('error', () => resolve(false))
    proc.on('close', (code) => resolve(code === 0))
  })
}

export async function checkDependencies(): Promise<{ ytdlp: boolean; ffmpeg: boolean }> {
  const [ytdlp, ffmpeg] = await Promise.all([checkBin('yt-dlp'), checkBin('ffmpeg')])
  return { ytdlp, ffmpeg }
}

// ── Progress parsing ──────────────────────────────────────────────────────────

const PROGRESS_RE = /\[download\]\s+([\d.]+)%\s+of\s+[\d.]+\S+\s+at\s+([\d.]+\S+)\s+ETA\s+(\S+)/

export interface DownloadProgress {
  percent: number
  speed: string
  eta: string
}

export function parseProgress(line: string): DownloadProgress | null {
  const match = PROGRESS_RE.exec(line)
  if (!match) return null
  return { percent: parseFloat(match[1]), speed: match[2], eta: match[3] }
}

// ── Downloader ────────────────────────────────────────────────────────────────

export interface DownloadOptions {
  url: string
  outputDir: string
}

let activeProcess: ChildProcess | null = null

export function cancelDownload() {
  if (activeProcess) { activeProcess.kill(); activeProcess = null }
}

export function startDownload(opts: DownloadOptions, win: BrowserWindow): void {
  if (activeProcess) {
    win.webContents.send('download:error', { message: 'A download is already in progress.' })
    return
  }

  // Resolve real binary paths at download time (not at check time)
  const ytdlp = getYtdlpPath()
  const ffmpeg = getFfmpegPath()

  const args = [
    '--extract-audio',
    '--audio-format', 'mp3',
    '--audio-quality', '0',
    '--restrict-filenames',
    '--no-overwrites',
    '--embed-metadata',
    '--embed-thumbnail',
    '--convert-thumbnails', 'jpg',
    '--progress',
    '--newline',
    '--ffmpeg-location', ffmpeg,
    '-o', join(opts.outputDir, '%(title)s.%(ext)s'),
    opts.url,
  ]

  // Inject fresh PATH so yt-dlp can find ffmpeg even if Electron's PATH is stale
  const env = { ...process.env, PATH: getWindowsFullPath() }

  const proc = spawn(ytdlp, args, { shell: false, env })
  activeProcess = proc

  let resolvedPath: string | null = null
  const stderrLines: string[] = []

  proc.stdout.on('data', (chunk: Buffer) => {
    for (const line of chunk.toString().split('\n')) {
      const destMatch =
        /\[ExtractAudio\] Destination:\s+(.+\.mp3)/.exec(line) ??
        /\[download\] (.+\.mp3) has already been downloaded/.exec(line)
      if (destMatch) resolvedPath = destMatch[1].trim()

      const progress = parseProgress(line)
      if (progress) win.webContents.send('download:progress', progress)
    }
  })

  proc.stderr.on('data', (chunk: Buffer) => {
    const text = chunk.toString().trim()
    if (text) {
      console.error('[yt-dlp stderr]', text)
      stderrLines.push(text)
    }
  })

  proc.on('close', (code) => {
    activeProcess = null
    if (code === 0 && resolvedPath) {
      win.webContents.send('download:done', { filePath: resolvedPath })
    } else if (code !== null) {
      const detail = stderrLines.length > 0
        ? stderrLines[stderrLines.length - 1]   // last stderr line is usually the actual error
        : 'Check the URL or try again.'
      win.webContents.send('download:error', { message: detail })
    }
  })

  proc.on('error', (err) => {
    activeProcess = null
    win.webContents.send('download:error', {
      message: `Failed to start yt-dlp: ${err.message}`,
    })
  })
}
