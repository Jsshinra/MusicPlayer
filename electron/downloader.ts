import { app, BrowserWindow } from 'electron'
import { spawn, ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import ffmpegStatic from 'ffmpeg-static'
import YTDlpWrap from 'yt-dlp-wrap'

// ── Binary resolution ─────────────────────────────────────────────────────────

export function getFfmpegPath(): string {
  if (app.isPackaged) {
    const bundled = join(process.resourcesPath, 'bin', 'ffmpeg' + (process.platform === 'win32' ? '.exe' : ''))
    if (existsSync(bundled)) return bundled
  }
  return ffmpegStatic!
}

function getYtdlpBinaryPath(): string {
  return join(app.getPath('userData'), `yt-dlp${process.platform === 'win32' ? '.exe' : ''}`)
}

export function getYtdlpPath(): string {
  return getYtdlpBinaryPath()
}

// ── Availability check ────────────────────────────────────────────────────────

async function ensureYtdlp(): Promise<boolean> {
  const binPath = getYtdlpBinaryPath()
  if (existsSync(binPath)) return true
  try {
    await YTDlpWrap.downloadFromGithub(binPath)
    return existsSync(binPath)
  } catch {
    return false
  }
}

export async function checkDependencies(): Promise<{ ytdlp: boolean; ffmpeg: boolean }> {
  const [ytdlp, ffmpeg] = await Promise.all([
    ensureYtdlp(),
    Promise.resolve(!!ffmpegStatic && existsSync(ffmpegStatic)),
  ])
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

  const proc = spawn(ytdlp, args, { shell: false })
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
