import { BrowserWindow } from 'electron'
import { spawn, ChildProcess } from 'node:child_process'
import { join } from 'node:path'
import { getYtdlpPath, getFfmpegPath, prepareIsolatedDir, moveIsolatedMp3s, removeIsolatedDir } from './downloader'

const RADIO_TMP_DIR = 'radio'

let radioProcess: ChildProcess | null = null
let isCancelling = false
// Per-process flag: a cancelled process may close after a new one started
const cancelledProcs = new WeakSet<ChildProcess>()

export function cancelRadio(): void {
  isCancelling = true
  if (radioProcess) {
    cancelledProcs.add(radioProcess)
    const pid = radioProcess.pid
    if (pid) {
      if (process.platform === 'win32') {
        try { require('child_process').execSync(`taskkill /F /T /PID ${pid}`, { stdio: 'ignore' }) } catch {}
      } else {
        try { process.kill(pid, 'SIGTERM') } catch {}
      }
    }
    radioProcess = null
  }
}

export interface RadioMixEntry {
  id: string
  title: string
  uploader: string
}

export function getRadioMixIds(seedId: string, limit = 25): Promise<RadioMixEntry[]> {
  return new Promise((resolve) => {
    const url = `https://www.youtube.com/watch?v=${seedId}&list=RD${seedId}`
    const proc = spawn(getYtdlpPath(), [
      '--flat-playlist', '--dump-single-json',
      '--playlist-end', String(limit),
      '--no-warnings', url,
    ], {
      shell: false,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
    })

    let stdout = ''
    proc.stdout.on('data', (b: Buffer) => { stdout += b.toString('utf8') })
    proc.on('close', (code) => {
      if (code !== 0) { resolve([]); return }
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const entries: any[] = JSON.parse(stdout.trim()).entries ?? []
        resolve(entries
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .map((e: any) => ({
            id: String(e.id ?? ''),
            title: String(e.title ?? ''),
            uploader: String(e.uploader ?? e.channel ?? ''),
          }))
          .filter((e) => e.id))
      } catch { resolve([]) }
    })
    proc.on('error', () => resolve([]))
  })
}

export function resolveSeedYoutubeId(title: string, artist: string): Promise<string | null> {
  return new Promise((resolve) => {
    const proc = spawn(getYtdlpPath(), [
      `ytsearch1:${artist} - ${title}`,
      '--flat-playlist', '--dump-single-json', '--no-warnings',
    ], {
      shell: false,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
    })

    let stdout = ''
    proc.stdout.on('data', (b: Buffer) => { stdout += b.toString('utf8') })
    proc.on('close', (code) => {
      if (code !== 0) { resolve(null); return }
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const entries: any[] = JSON.parse(stdout.trim()).entries ?? []
        resolve(entries[0]?.id ?? null)
      } catch { resolve(null) }
    })
    proc.on('error', () => resolve(null))
  })
}

export async function downloadRadioTrack(
  videoId: string,
  outputDir: string,
  win: BrowserWindow,
): Promise<void> {
  if (radioProcess) return

  isCancelling = false
  const url = `https://www.youtube.com/watch?v=${videoId}`
  // Private folder so a concurrent regular download can't pick up this file (and vice versa)
  const isolatedDir = prepareIsolatedDir(outputDir, RADIO_TMP_DIR)

  return new Promise<void>((resolve) => {
    const proc = spawn(getYtdlpPath(), [
      '--extract-audio', '--audio-format', 'mp3', '--audio-quality', '0',
      '--no-overwrites', '--embed-metadata', '--embed-thumbnail',
      '--convert-thumbnails', 'jpg',
      '--ffmpeg-location', getFfmpegPath(),
      '-o', join(isolatedDir, '%(title)s.%(ext)s'),
      url,
    ], {
      shell: false,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
    })

    radioProcess = proc

    proc.on('close', () => {
      if (radioProcess === proc) radioProcess = null
      if (cancelledProcs.has(proc)) { removeIsolatedDir(isolatedDir); resolve(); return }

      for (const filePath of moveIsolatedMp3s(isolatedDir, outputDir)) {
        win.webContents.send('radio:track-ready', { filePath, youtubeId: videoId })
      }

      win.webContents.send('radio:download-done')
      resolve()
    })

    proc.on('error', () => {
      if (radioProcess === proc) radioProcess = null
      removeIsolatedDir(isolatedDir)
      win.webContents.send('radio:download-done')
      resolve()
    })
  })
}
