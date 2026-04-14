import { app, BrowserWindow } from 'electron'
import { spawn, execSync, ChildProcess } from 'node:child_process'
import { existsSync, readdirSync, writeFileSync, unlinkSync } from 'node:fs'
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
const PLAYLIST_ITEM_RE = /\[download\] Downloading item (\d+) of (\d+)/
const ALREADY_DOWNLOADED_RE = /^\[download\] (.+) has already been downloaded$/

export interface DownloadProgress {
  percent: number
  speed: string
  eta: string
  playlistIndex?: number
  playlistCount?: number
}

export function parseProgress(line: string): DownloadProgress | null {
  const match = PROGRESS_RE.exec(line)
  if (!match) return null
  return { percent: parseFloat(match[1]), speed: match[2], eta: match[3] }
}

// ── Search ────────────────────────────────────────────────────────────────────

export interface YoutubeSearchResult {
  id: string
  title: string
  url: string
  thumbnail: string
  duration: number | null
  channel: string
  viewCount: number | null
}

let activeSearchProcess: ChildProcess | null = null

export function searchYoutube(query: string, count: number): Promise<YoutubeSearchResult[]> {
  // Cancel any in-flight search
  if (activeSearchProcess) { activeSearchProcess.kill(); activeSearchProcess = null }

  return new Promise((resolve) => {
    const ytdlp = getYtdlpPath()

    const proc = spawn(ytdlp, [
      `ytsearch${count}:${query}`,
      '--flat-playlist',
      '--dump-single-json',
      '--no-warnings',
    ], {
      shell: false,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
    })

    activeSearchProcess = proc
    let stdout = ''

    proc.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString('utf8') })

    proc.on('close', (code) => {
      if (activeSearchProcess === proc) activeSearchProcess = null
      if (code !== 0) { resolve([]); return }
      try {
        const data = JSON.parse(stdout.trim())
        const entries: unknown[] = Array.isArray(data.entries) ? data.entries : []
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        resolve(entries.map((e: any): YoutubeSearchResult => ({
          id:        e.id,
          title:     e.title        || 'Unknown',
          url:       `https://www.youtube.com/watch?v=${e.id}`,
          thumbnail: `https://i.ytimg.com/vi/${e.id}/hqdefault.jpg`,
          duration:  typeof e.duration   === 'number' ? e.duration   : null,
          channel:   e.channel || e.uploader || e.uploader_id || '',
          viewCount: typeof e.view_count === 'number' ? e.view_count : null,
        })))
      } catch { resolve([]) }
    })

    proc.on('error', () => {
      if (activeSearchProcess === proc) activeSearchProcess = null
      resolve([])
    })
  })
}

// ── Downloader ────────────────────────────────────────────────────────────────

export interface DownloadOptions {
  url: string
  outputDir: string
}

let activeProcess: ChildProcess | null = null
// Track the specific process that was cancelled rather than a boolean flag.
// A boolean gets reset when the next download starts, causing the old (still-running)
// process to emit events as if it completed normally.
let cancelledProcess: ChildProcess | null = null

function killProcess(proc: ChildProcess) {
  const pid = proc.pid
  if (!pid) return
  if (process.platform === 'win32') {
    // On Windows, kill() only terminates the direct child; yt-dlp may have spawned
    // ffmpeg subprocesses that keep running. taskkill /F /T kills the whole tree.
    try { execSync(`taskkill /F /T /PID ${pid}`, { stdio: 'ignore' }) } catch {}
  } else {
    try { process.kill(pid, 'SIGTERM') } catch {}
  }
}

export function cancelDownload() {
  if (activeProcess) {
    cancelledProcess = activeProcess
    killProcess(activeProcess)
    activeProcess = null
  }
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

  // Snapshot existing MP3s before download so we can diff afterwards.
  // readdirSync uses the native OS API (UTF-16 on Windows) — handles any filename encoding.
  const existingMp3s = new Set(
    readdirSync(opts.outputDir).filter(f => f.toLowerCase().endsWith('.mp3'))
  )

  const proc = spawn(ytdlp, args, {
    shell: false,
    env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
  })
  activeProcess = proc

  const stderrLines: string[] = []
  let playlistIndex: number | undefined
  let playlistCount: number | undefined
  // Paths skipped by --no-overwrites that already exist on disk
  const alreadyDownloaded: string[] = []

  proc.stdout.on('data', (chunk: Buffer) => {
    for (const rawLine of chunk.toString('utf8').split('\n')) {
      const line = rawLine.trimEnd()
      if (!line) continue

      // Playlist item counter: "[download] Downloading item 2 of 10"
      const itemMatch = PLAYLIST_ITEM_RE.exec(line)
      if (itemMatch) {
        playlistIndex = parseInt(itemMatch[1], 10)
        playlistCount = parseInt(itemMatch[2], 10)
      }

      // Track skipped because the file already exists
      const alreadyMatch = ALREADY_DOWNLOADED_RE.exec(line)
      if (alreadyMatch) {
        alreadyDownloaded.push(alreadyMatch[1])
      }

      const progress = parseProgress(line)
      if (progress) {
        win.webContents.send('download:progress', {
          ...progress,
          ...(playlistCount !== undefined ? { playlistIndex, playlistCount } : {}),
        })
      }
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
    if (activeProcess === proc) activeProcess = null

    // User explicitly cancelled this specific process — don't report error or done
    if (cancelledProcess === proc) {
      cancelledProcess = null
      return
    }

    // Always diff for new MP3s regardless of exit code — yt-dlp can partially succeed
    // on a playlist (downloading N tracks) then exit non-zero due to one unavailable video.
    const newMp3s = readdirSync(opts.outputDir)
      .filter(f => f.toLowerCase().endsWith('.mp3') && !existingMp3s.has(f))

    // Emit done for every newly downloaded track
    for (const fileName of newMp3s) {
      win.webContents.send('download:done', { filePath: join(opts.outputDir, fileName) })
    }

    // Also emit done for tracks that were skipped by --no-overwrites (already on disk).
    // These still need to be added to the playlist even if they weren't re-downloaded.
    for (const filePath of alreadyDownloaded) {
      if (existsSync(filePath) && filePath.toLowerCase().endsWith('.mp3')) {
        win.webContents.send('download:done', { filePath })
      }
    }

    const totalEmitted = newMp3s.length + alreadyDownloaded.filter(
      p => existsSync(p) && p.toLowerCase().endsWith('.mp3')
    ).length

    if (code === 0) {
      if (totalEmitted > 0) {
        win.webContents.send('download:batch-done', { count: totalEmitted })
      } else {
        win.webContents.send('download:error', { message: 'No new tracks downloaded. The file may already exist.' })
      }
    } else if (code !== null) {
      // Partial success: some tracks downloaded but yt-dlp exited with error
      // (e.g. one unavailable video in a playlist). Keep what we got.
      const detail = stderrLines.length > 0
        ? stderrLines[stderrLines.length - 1]
        : 'Check the URL or try again.'
      win.webContents.send('download:error', { message: detail })
    }
  })

  proc.on('error', (err) => {
    if (activeProcess === proc) activeProcess = null
    if (cancelledProcess === proc) { cancelledProcess = null; return }
    win.webContents.send('download:error', {
      message: `Failed to start yt-dlp: ${err.message}`,
    })
  })
}

// ── Spotify batch downloader ──────────────────────────────────────────────────

export function startSpotifyDownload(
  tracks: Array<{ title: string; artist: string }>,
  outputDir: string,
  win: BrowserWindow
): void {
  if (activeProcess) {
    win.webContents.send('download:error', { message: 'A download is already in progress.' })
    return
  }

  const ytdlp = getYtdlpPath()
  const ffmpeg = getFfmpegPath()
  const totalTracks = tracks.length

  // One ytsearch1 query per line
  const batchPath = join(app.getPath('userData'), `spotify-batch-${Date.now()}.txt`)
  const queries = tracks
    .map((t) => `ytsearch1:${t.artist ? `${t.artist} - ` : ''}${t.title}`)
    .join('\n')
  writeFileSync(batchPath, queries, 'utf8')

  const args = [
    '--extract-audio',
    '--audio-format', 'mp3',
    '--audio-quality', '0',
    '--no-overwrites',
    '--embed-metadata',
    '--embed-thumbnail',
    '--convert-thumbnails', 'jpg',
    '--progress',
    '--newline',
    '--ffmpeg-location', ffmpeg,
    '-o', join(outputDir, '%(title)s.%(ext)s'),
    '--batch-file', batchPath,
  ]

  const existingMp3s = new Set(
    readdirSync(outputDir).filter((f) => f.toLowerCase().endsWith('.mp3'))
  )

  const proc = spawn(ytdlp, args, {
    shell: false,
    env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
  })
  activeProcess = proc

  const stderrLines: string[] = []
  const alreadyDownloaded: string[] = []
  // Count completed tracks by watching for audio extraction completion
  let completedTracks = 0

  proc.stdout.on('data', (chunk: Buffer) => {
    for (const rawLine of chunk.toString('utf8').split('\n')) {
      const line = rawLine.trimEnd()
      if (!line) continue

      // A track finished extraction — advance the counter
      if (line.startsWith('[ExtractAudio] Destination:')) {
        completedTracks++
        // Send a synthetic 100% progress pulse so the UI counter updates
        win.webContents.send('download:progress', {
          percent: 100,
          speed: '',
          eta: '',
          playlistIndex: completedTracks,
          playlistCount: totalTracks,
        })
      }

      // Track skipped because the file already exists
      const alreadyMatch = ALREADY_DOWNLOADED_RE.exec(line)
      if (alreadyMatch) {
        alreadyDownloaded.push(alreadyMatch[1])
        completedTracks++
        win.webContents.send('download:progress', {
          percent: 100,
          speed: '',
          eta: '',
          playlistIndex: completedTracks,
          playlistCount: totalTracks,
        })
      }

      const progress = parseProgress(line)
      if (progress) {
        win.webContents.send('download:progress', {
          ...progress,
          playlistIndex: completedTracks + 1,
          playlistCount: totalTracks,
        })
      }
    }
  })

  proc.stderr.on('data', (chunk: Buffer) => {
    const text = chunk.toString().trim()
    if (text) stderrLines.push(text)
  })

  proc.on('close', (code) => {
    if (activeProcess === proc) activeProcess = null

    try { unlinkSync(batchPath) } catch { /* already gone */ }

    if (cancelledProcess === proc) {
      cancelledProcess = null
      return
    }

    const newMp3s = readdirSync(outputDir)
      .filter((f) => f.toLowerCase().endsWith('.mp3') && !existingMp3s.has(f))

    for (const fileName of newMp3s) {
      win.webContents.send('download:done', { filePath: join(outputDir, fileName) })
    }

    for (const filePath of alreadyDownloaded) {
      if (existsSync(filePath) && filePath.toLowerCase().endsWith('.mp3')) {
        win.webContents.send('download:done', { filePath })
      }
    }

    const totalEmitted = newMp3s.length + alreadyDownloaded.filter(
      (p) => existsSync(p) && p.toLowerCase().endsWith('.mp3')
    ).length

    if (totalEmitted > 0) {
      win.webContents.send('download:batch-done', { count: totalEmitted })
    } else if (code !== 0) {
      const detail = stderrLines.length > 0
        ? stderrLines[stderrLines.length - 1]
        : 'Check the URL or try again.'
      win.webContents.send('download:error', { message: detail })
    } else {
      win.webContents.send('download:error', {
        message: 'No new tracks downloaded. The files may already exist.',
      })
    }
  })

  proc.on('error', (err) => {
    if (activeProcess === proc) activeProcess = null
    if (cancelledProcess === proc) { cancelledProcess = null; return }
    try { unlinkSync(batchPath) } catch { /* already gone */ }
    win.webContents.send('download:error', { message: `Failed to start yt-dlp: ${err.message}` })
  })
}
