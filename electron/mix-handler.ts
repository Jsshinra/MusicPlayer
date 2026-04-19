import { BrowserWindow } from 'electron'
import { spawn, ChildProcess } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { getYtdlpPath, getFfmpegPath } from './downloader'

const MIX_LIMIT = 10

let mixProcess: ChildProcess | null = null
let isCancelling = false

export function cancelMix(): void {
  isCancelling = true
  if (mixProcess) {
    const pid = mixProcess.pid
    if (pid) {
      if (process.platform === 'win32') {
        try { require('child_process').execSync(`taskkill /F /T /PID ${pid}`, { stdio: 'ignore' }) } catch {}
      } else {
        try { process.kill(pid, 'SIGTERM') } catch {}
      }
    }
    mixProcess = null
  }
}

function extractMixIds(videoId: string): Promise<string[]> {
  return new Promise((resolve) => {
    const url = `https://www.youtube.com/watch?v=${videoId}&list=RD${videoId}`
    const proc = spawn(getYtdlpPath(), [
      '--flat-playlist',
      '--dump-single-json',
      '--playlist-end', String(MIX_LIMIT),
      '--no-warnings',
      url,
    ], {
      shell: false,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
    })

    let stdout = ''
    proc.stdout.on('data', (b: Buffer) => { stdout += b.toString('utf8') })
    proc.on('close', (code) => {
      if (code !== 0) { resolve([]); return }
      try {
        const data = JSON.parse(stdout.trim())
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const entries: any[] = Array.isArray(data.entries) ? data.entries : []
        resolve(entries.map((e) => e.id as string).filter(Boolean))
      } catch { resolve([]) }
    })
    proc.on('error', () => resolve([]))
  })
}

export async function startMixDownload(
  videoId: string,
  outputDir: string,
  win: BrowserWindow,
  alreadyKnownIds: string[],
): Promise<void> {
  if (mixProcess) {
    win.webContents.send('mix:error', 'A mix is already running.')
    return
  }

  isCancelling = false

  // 1. Extract mix IDs
  win.webContents.send('mix:progress', { done: 0, total: 0, stage: 'extracting' })
  const ids = await extractMixIds(videoId)

  if (isCancelling) return
  if (ids.length === 0) {
    win.webContents.send('mix:error', 'No se pudieron obtener canciones del mix.')
    return
  }

  // 2. Filter out tracks already in the library
  const toDownload = ids.filter((id) => !alreadyKnownIds.includes(id))
  const total = toDownload.length

  if (total === 0) {
    win.webContents.send('mix:done', { count: 0 })
    return
  }

  win.webContents.send('mix:progress', { done: 0, total, stage: 'downloading' })

  // 3. Download one by one sequentially
  let done = 0

  for (const id of toDownload) {
    if (isCancelling) break

    const url = `https://www.youtube.com/watch?v=${id}`
    const existingMp3s = new Set(
      readdirSync(outputDir).filter((f) => f.toLowerCase().endsWith('.mp3'))
    )

    await new Promise<void>((resolve) => {
      const proc = spawn(getYtdlpPath(), [
        '--extract-audio',
        '--audio-format', 'mp3',
        '--audio-quality', '0',
        '--no-overwrites',
        '--embed-metadata',
        '--embed-thumbnail',
        '--convert-thumbnails', 'jpg',
        '--ffmpeg-location', getFfmpegPath(),
        '-o', join(outputDir, '%(title)s.%(ext)s'),
        url,
      ], {
        shell: false,
        env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
      })

      mixProcess = proc

      proc.on('close', () => {
        mixProcess = null
        if (isCancelling) { resolve(); return }

        const newMp3s = readdirSync(outputDir)
          .filter((f) => f.toLowerCase().endsWith('.mp3') && !existingMp3s.has(f))

        for (const fileName of newMp3s) {
          win.webContents.send('mix:track-ready', { filePath: join(outputDir, fileName) })
        }

        done++
        win.webContents.send('mix:progress', { done, total, stage: 'downloading' })
        resolve()
      })

      proc.on('error', () => { mixProcess = null; resolve() })
    })
  }

  if (!isCancelling) {
    win.webContents.send('mix:done', { count: done })
  }
}
