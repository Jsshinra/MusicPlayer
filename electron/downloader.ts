import { app, BrowserWindow } from 'electron'
import { spawn, execSync, ChildProcess } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync, unlinkSync } from 'node:fs'
import { delimiter, extname, join } from 'node:path'
import { writeFile } from 'node:fs/promises'
import { StringDecoder } from 'node:string_decoder'
import { promisify } from 'node:util'
import { gunzip } from 'node:zlib'
import YTDlpWrap from 'yt-dlp-wrap'

// ── Binary resolution ─────────────────────────────────────────────────────────

// FFmpeg is not bundled: Lumen uses the one installed on the system and, if
// there is none, downloads it into userData the first time (like yt-dlp).
// Pinned release, checked by SHA-256 before it is ever run.
const FFMPEG_URL = 'https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/ffmpeg-win32-x64.gz'
const FFMPEG_SHA256 = '8883a3dffbd0a16cf4ef95206ea05283f78908dbfb118f73c83f4951dcc06d77'
const FFMPEG_TIMEOUT_MS = 5 * 60_000

function findFfmpeg(): string | null {
  const exe = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'
  const dirs = (process.env.PATH ?? '').split(delimiter)
  // winget's shortcut folder, in case PATH changed after Lumen's parent process started
  if (process.env.LOCALAPPDATA) dirs.push(join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links'))
  dirs.push(app.getPath('userData')) // the copy Lumen downloaded
  return dirs.filter(Boolean).map((dir) => join(dir, exe)).find((path) => existsSync(path)) ?? null
}

export function getFfmpegPath(): string {
  return findFfmpeg() ?? 'ffmpeg'
}

async function downloadFfmpeg(): Promise<void> {
  const res = await fetch(FFMPEG_URL, { signal: AbortSignal.timeout(FFMPEG_TIMEOUT_MS) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const archive = Buffer.from(await res.arrayBuffer())
  if (createHash('sha256').update(archive).digest('hex') !== FFMPEG_SHA256) throw new Error('checksum mismatch')
  const dest = join(app.getPath('userData'), 'ffmpeg.exe')
  // Write aside and rename, so a half-written file is never picked up
  await writeFile(`${dest}.part`, await promisify(gunzip)(archive))
  renameSync(`${dest}.part`, dest)
}

let ffmpegDownload: Promise<void> | null = null

/** Resolves true once FFmpeg is available (never rejects). */
export async function ensureFfmpeg(): Promise<boolean> {
  if (findFfmpeg()) return true
  if (process.platform !== 'win32' || process.arch !== 'x64') return false
  ffmpegDownload ??= downloadFfmpeg()
    .catch((err) => console.error('[ffmpeg] download failed', err))
    .finally(() => { ffmpegDownload = null })
  await ffmpegDownload
  return findFfmpeg() !== null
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

// ── Self-update ───────────────────────────────────────────────────────────────
// YouTube regularly breaks old yt-dlp builds (typically HTTP 403 on music
// videos), and the binary used to be downloaded once and never touched again.
// Update it once per app launch; every yt-dlp spawn waits for it via ytdlpReady().

let ytdlpUpdatePromise: Promise<void> | null = null
const YTDLP_UPDATE_TIMEOUT_MS = 30_000

export function updateYtdlp(): Promise<void> {
  if (!ytdlpUpdatePromise) {
    ytdlpUpdatePromise = (async () => {
      if (!(await ensureYtdlp())) return
      await new Promise<void>((resolve) => {
        const proc = spawn(getYtdlpBinaryPath(), ['-U'], {
          shell: false,
          env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
        })
        const timer = setTimeout(() => { killProcess(proc); resolve() }, YTDLP_UPDATE_TIMEOUT_MS)
        proc.stdout.on('data', (b: Buffer) => console.log('[yt-dlp -U]', b.toString('utf8').trim()))
        proc.on('close', () => { clearTimeout(timer); resolve() })
        proc.on('error', () => { clearTimeout(timer); resolve() })
      })
    })()
  }
  return ytdlpUpdatePromise
}

/** Resolves once any in-flight self-update has finished (never rejects). */
export async function ytdlpReady(): Promise<void> {
  // Downloads also need FFmpeg, so wait for it here too
  await Promise.all([ytdlpUpdatePromise, ensureFfmpeg()])
}

// ── Isolated downloads (radio / mix) ──────────────────────────────────────────
// Radio and mix downloads can run at the same time as a regular download, and
// all of them detect new files by diffing a folder. Sharing the music folder,
// each one "saw" the others' files: a radio track got added to the playlist
// being downloaded, and downloaded songs got flagged as radio downloads (so
// "delete all" in Radio downloads removed them from disk).
// Radio/mix now download into their own subfolder; their files are moved into
// the music folder and registered here so regular downloads skip them.

const claimedByIsolatedJobs = new Set<string>()
const claimKey = (p: string) => p.toLowerCase()

export function isClaimedByIsolatedJob(filePath: string): boolean {
  return claimedByIsolatedJobs.has(claimKey(filePath))
}

const ISOLATED_DIR_PREFIX = '.lumen-tmp-'

/** Creates a unique private download folder inside outputDir (one per yt-dlp process). */
export function prepareIsolatedDir(outputDir: string, label: string): string {
  const dir = join(outputDir, `${ISOLATED_DIR_PREFIX}${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
  mkdirSync(dir, { recursive: true })
  return dir
}

/** Removes private folders left behind by a crash or a killed process. Call at startup. */
export function cleanupStaleIsolatedDirs(outputDir: string): void {
  try {
    for (const name of readdirSync(outputDir)) {
      if (name.startsWith(ISOLATED_DIR_PREFIX)) removeIsolatedDir(join(outputDir, name))
    }
  } catch { /* ignore */ }
}

export function removeIsolatedDir(dir: string): void {
  try { rmSync(dir, { recursive: true, force: true }) } catch { /* ignore */ }
}

/** Moves every MP3 from the private folder into outputDir (never overwriting) and returns the final paths. */
export function moveIsolatedMp3s(isolatedDir: string, outputDir: string): string[] {
  const moved: string[] = []
  let files: string[] = []
  try { files = readdirSync(isolatedDir) } catch { return moved }
  for (const fileName of files) {
    if (!fileName.toLowerCase().endsWith('.mp3')) continue
    const ext = extname(fileName)
    const base = fileName.slice(0, -ext.length)
    let dest = join(outputDir, fileName)
    for (let i = 1; existsSync(dest); i++) dest = join(outputDir, `${base} (${i})${ext}`)
    try {
      renameSync(join(isolatedDir, fileName), dest)
      claimedByIsolatedJobs.add(claimKey(dest))
      moved.push(dest)
    } catch (err) {
      console.error('[download] could not move', fileName, err)
    }
  }
  removeIsolatedDir(isolatedDir)
  return moved
}

export async function checkDependencies(): Promise<{ ytdlp: boolean; ffmpeg: boolean }> {
  const [ytdlp, ffmpeg] = await Promise.all([
    ensureYtdlp(),
    ensureFfmpeg(),
  ])
  return { ytdlp, ffmpeg }
}

// ── Progress parsing ──────────────────────────────────────────────────────────

/**
 * Calls onLine for every complete stdout line. A 'data' chunk can end in the
 * middle of a line or of a multi-byte UTF-8 character; splitting each chunk on
 * its own garbled those lines (missed "has already been downloaded", so songs
 * you already had weren't added to the playlist being downloaded).
 */
function onStdoutLines(stream: NodeJS.ReadableStream, onLine: (line: string) => void): void {
  const decoder = new StringDecoder('utf8')
  let pending = ''
  stream.on('data', (chunk: Buffer) => {
    pending += decoder.write(chunk)
    const lines = pending.split('\n')
    pending = lines.pop() ?? ''
    for (const line of lines) onLine(line)
  })
  stream.on('end', () => {
    pending += decoder.end()
    if (pending) onLine(pending)
    pending = ''
  })
}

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

// ── Playlist search ───────────────────────────────────────────────────────────

export interface YoutubePlaylistResult {
  id: string
  title: string
  url: string
  thumbnail: string
  trackCount: number | null
  channel: string
}

let activePlaylistSearchProcess: ChildProcess | null = null

export function searchYoutubePlaylists(query: string, count: number): Promise<YoutubePlaylistResult[]> {
  if (activePlaylistSearchProcess) { activePlaylistSearchProcess.kill(); activePlaylistSearchProcess = null }
  if (activeSearchProcess) { activeSearchProcess.kill(); activeSearchProcess = null }

  return new Promise((resolve) => {
    const ytdlp = getYtdlpPath()
    // sp=EgIQAw%3D%3D is the YouTube filter for Playlists only
    const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&sp=EgIQAw%3D%3D`

    const proc = spawn(ytdlp, [
      searchUrl,
      '--flat-playlist',
      '--dump-single-json',
      '--no-warnings',
      '--playlist-items', `1:${count}`,
    ], {
      shell: false,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
    })

    activePlaylistSearchProcess = proc
    let stdout = ''

    proc.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString('utf8') })

    proc.on('close', (code) => {
      if (activePlaylistSearchProcess === proc) activePlaylistSearchProcess = null
      if (code !== 0) { resolve([]); return }
      try {
        const data = JSON.parse(stdout.trim())
        const entries: unknown[] = Array.isArray(data.entries) ? data.entries : []
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        resolve(entries.map((e: any): YoutubePlaylistResult => ({
          id: e.id || '',
          title: e.title || 'Unknown',
          url: e.url
            ? (e.url.startsWith('http') ? e.url : `https://www.youtube.com${e.url}`)
            : `https://www.youtube.com/playlist?list=${e.id}`,
          thumbnail: Array.isArray(e.thumbnails) && e.thumbnails.length > 0
            ? (e.thumbnails[e.thumbnails.length - 1].url || '')
            : '',
          trackCount: typeof e.playlist_count === 'number' ? e.playlist_count : null,
          channel: e.channel || e.uploader || e.uploader_id || '',
        })))
      } catch { resolve([]) }
    })

    proc.on('error', () => {
      if (activePlaylistSearchProcess === proc) activePlaylistSearchProcess = null
      resolve([])
    })
  })
}

// ── Album tracklist search ───────────────────────────────────────────────────

export interface AlbumTrackInfo {
  id: string
  title: string
  url: string
  duration: number | null
}

async function expandPlaylistWithMeta(playlistUrl: string): Promise<AlbumTrackInfo[]> {
  return new Promise((resolve) => {
    const proc = spawn(getYtdlpPath(), [
      '--flat-playlist',
      '--dump-single-json',
      '--no-warnings',
      playlistUrl,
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
        const entries: unknown[] = Array.isArray(data.entries) ? data.entries : []
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        resolve(entries.map((e: any): AlbumTrackInfo => ({
          id: e.id,
          title: e.title || 'Unknown',
          url: `https://www.youtube.com/watch?v=${e.id}`,
          duration: typeof e.duration === 'number' ? e.duration : null,
        })))
      } catch { resolve([]) }
    })
    proc.on('error', () => resolve([]))
  })
}

const JUNK_TITLE_RE = /\b(playlist|mix\b|compilation|hours?\b|mashup)/i

function filterAlbumTracks(tracks: AlbumTrackInfo[]): AlbumTrackInfo[] {
  return tracks.filter((t) => {
    if (t.duration != null && t.duration > 900) return false
    if (JUNK_TITLE_RE.test(t.title)) return false
    return true
  })
}

function normalizeForSort(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim()
}

export async function searchAlbumTracklist(artist: string, album: string): Promise<AlbumTrackInfo[]> {
  const queries = [`${artist} ${album} album`, `${artist} ${album}`]
  const albumNorm = normalizeForSort(album)

  for (const query of queries) {
    const playlists = await searchYoutubePlaylists(query, 10)
    if (playlists.length === 0) continue

    const sorted = [...playlists].sort((a, b) => {
      // 1. Playlist title matches album name
      const aTitle = normalizeForSort(a.title).includes(albumNorm) ? 0 : 1
      const bTitle = normalizeForSort(b.title).includes(albumNorm) ? 0 : 1
      if (aTitle !== bTitle) return aTitle - bTitle
      // 2. Official YouTube Music albums (OLAK5uy_ prefix)
      const aOlak = a.id.startsWith('OLAK5uy_') ? 0 : 1
      const bOlak = b.id.startsWith('OLAK5uy_') ? 0 : 1
      if (aOlak !== bOlak) return aOlak - bOlak
      // 3. Auto-generated "Topic" channels
      const aTopic = /- topic$/i.test(a.channel) ? 0 : 1
      const bTopic = /- topic$/i.test(b.channel) ? 0 : 1
      if (aTopic !== bTopic) return aTopic - bTopic
      // 4. Reasonable album-sized track count
      const inRange = (n: number | null) => n != null && n >= 4 && n <= 40
      const aRange = inRange(a.trackCount) ? 0 : 1
      const bRange = inRange(b.trackCount) ? 0 : 1
      return aRange - bRange
    })

    for (const pl of sorted) {
      if (pl.trackCount != null && pl.trackCount > 50) continue
      const raw = await expandPlaylistWithMeta(pl.url)
      const tracks = filterAlbumTracks(raw)
      if (tracks.length >= 3) return tracks
    }
  }
  return []
}

// ── Batch URL download ──────────────────────────────────────────────────────

export function startBatchUrlDownload(urls: string[], outputDir: string, win: BrowserWindow): void {
  if (isDownloadBusy()) {
    win.webContents.send('download:error', { message: 'A download is already in progress.' })
    return
  }
  runParallelBatch(urls, outputDir, win)
}

// ── Downloader ────────────────────────────────────────────────────────────────

export interface DownloadOptions {
  url: string
  outputDir: string
}

// A single logical download may spawn multiple yt-dlp processes (parallel
// Spotify batches). We track them all so a cancel tears down the whole set,
// and so a second download request is rejected while any are alive.
const activeProcesses: Set<ChildProcess> = new Set()
// True from the moment a download is accepted until its processes are spawned
// (playlist expansion is async — without this a double click started two).
let isStartingDownload = false

function isDownloadBusy(): boolean {
  return isStartingDownload || activeProcesses.size > 0
}
// Processes killed by the user — their close/error events should be ignored
// rather than reported to the UI.
const cancelledProcesses: WeakSet<ChildProcess> = new WeakSet()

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
  for (const proc of activeProcesses) {
    cancelledProcesses.add(proc)
    killProcess(proc)
  }
  activeProcesses.clear()
}

// Any URL carrying a list=, /playlist, /sets/, /album/ or /playlists/ segment
// is treated as a multi-item source and pre-expanded to individual URLs so we
// can parallelise. Plain watch URLs fall through to the single-process path.
const PLAYLIST_URL_RE = /(?:[?&]list=|\/playlist\?|\/sets\/|\/album\/|\/playlists\/)/i

// Returns an array of individual video URLs for a playlist URL, or null if
// expansion failed (we'll fall back to handing the URL to yt-dlp directly).
async function expandPlaylist(playlistUrl: string): Promise<string[] | null> {
  return new Promise((resolve) => {
    const proc = spawn(getYtdlpPath(), [
      '--flat-playlist',
      '--print', 'url',
      '--no-warnings',
      playlistUrl,
    ], {
      shell: false,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
    })
    let stdout = ''
    proc.stdout.on('data', (b: Buffer) => { stdout += b.toString('utf8') })
    proc.on('close', (code) => {
      if (code !== 0) { resolve(null); return }
      const urls = stdout.split('\n').map((l) => l.trim()).filter(Boolean)
      resolve(urls)
    })
    proc.on('error', () => resolve(null))
  })
}

export async function startDownload(opts: DownloadOptions, win: BrowserWindow): Promise<void> {
  if (isDownloadBusy()) {
    win.webContents.send('download:error', { message: 'A download is already in progress.' })
    return
  }
  isStartingDownload = true
  try {
    await startDownloadUnguarded(opts, win)
  } finally {
    isStartingDownload = false
  }
}

async function startDownloadUnguarded(opts: DownloadOptions, win: BrowserWindow): Promise<void> {
  // Playlist URL → expand to individual URLs, then run in parallel via the
  // same batch runner used for Spotify.
  if (PLAYLIST_URL_RE.test(opts.url)) {
    const urls = await expandPlaylist(opts.url)
    if (urls && urls.length > 1) {
      runParallelBatch(urls, opts.outputDir, win)
      return
    }
    // Expansion failed or came back as a single item — fall through to the
    // single-process path below.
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
  activeProcesses.add(proc)

  const stderrLines: string[] = []
  let playlistIndex: number | undefined
  let playlistCount: number | undefined
  // Paths skipped by --no-overwrites that already exist on disk
  const alreadyDownloaded: string[] = []

  onStdoutLines(proc.stdout, (rawLine) => {
    const line = rawLine.trimEnd()
    if (!line) return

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
  })

  proc.stderr.on('data', (chunk: Buffer) => {
    const text = chunk.toString().trim()
    if (text) {
      console.error('[yt-dlp stderr]', text)
      stderrLines.push(text)
    }
  })

  proc.on('close', (code) => {
    activeProcesses.delete(proc)

    // User explicitly cancelled this specific process — don't report error or done
    if (cancelledProcesses.has(proc)) return

    // Always diff for new MP3s regardless of exit code — yt-dlp can partially succeed
    // on a playlist (downloading N tracks) then exit non-zero due to one unavailable video.
    const newMp3s = readdirSync(opts.outputDir)
      .filter(f => f.toLowerCase().endsWith('.mp3') && !existingMp3s.has(f))
      .filter(f => !isClaimedByIsolatedJob(join(opts.outputDir, f)))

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
    activeProcesses.delete(proc)
    if (cancelledProcesses.has(proc)) return
    win.webContents.send('download:error', {
      message: `Failed to start yt-dlp: ${err.message}`,
    })
  })
}

// ── Parallel batch runner ─────────────────────────────────────────────────
// Splits a list of items (either video URLs or ytsearch1: queries) into
// BATCH_CONCURRENCY round-robin chunks and spawns one yt-dlp per chunk.
// Round-robin (vs. sequential slices) keeps each worker's expected completion
// time roughly equal — if one slice contained a cluster of slow/unavailable
// videos, sequential slicing would leave one worker finishing long after the
// others. 3 workers is a sweet spot: meaningfully faster than serial without
// getting throttled by YouTube or saturating the user's connection.

const BATCH_CONCURRENCY = 3

function runParallelBatch(
  items: string[],
  outputDir: string,
  win: BrowserWindow,
): void {
  const ytdlp = getYtdlpPath()
  const ffmpeg = getFfmpegPath()
  const totalTracks = items.length

  const workerCount = Math.min(BATCH_CONCURRENCY, totalTracks)
  const chunks: string[][] = Array.from({ length: workerCount }, () => [])
  items.forEach((item, i) => chunks[i % workerCount].push(item))

  const existingMp3s = new Set(
    readdirSync(outputDir).filter((f) => f.toLowerCase().endsWith('.mp3'))
  )

  const stderrLines: string[] = []
  const alreadyDownloaded: string[] = []
  let completedTracks = 0
  let closedCount = 0
  let anyNonZeroExit = false
  const batchPaths: string[] = []
  const procs: ChildProcess[] = []

  const cleanupBatchFiles = () => {
    for (const p of batchPaths) {
      try { unlinkSync(p) } catch { /* already gone */ }
    }
  }

  const emitProgressPulse = () => {
    win.webContents.send('download:progress', {
      percent: 100,
      speed: '',
      eta: '',
      playlistIndex: completedTracks,
      playlistCount: totalTracks,
    })
  }

  const onAllClosed = () => {
    cleanupBatchFiles()
    if (procs.some((p) => cancelledProcesses.has(p))) return

    const newMp3s = readdirSync(outputDir)
      .filter((f) => f.toLowerCase().endsWith('.mp3') && !existingMp3s.has(f))
      .filter((f) => !isClaimedByIsolatedJob(join(outputDir, f)))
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
    } else if (anyNonZeroExit) {
      const detail = stderrLines.length > 0
        ? stderrLines[stderrLines.length - 1]
        : 'Check the URL or try again.'
      win.webContents.send('download:error', { message: detail })
    } else {
      win.webContents.send('download:error', {
        message: 'No new tracks downloaded. The files may already exist.',
      })
    }
  }

  chunks.forEach((chunk, i) => {
    const batchPath = join(app.getPath('userData'), `batch-${Date.now()}-${i}.txt`)
    batchPaths.push(batchPath)
    writeFileSync(batchPath, chunk.join('\n'), 'utf8')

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

    const proc = spawn(ytdlp, args, {
      shell: false,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
    })
    procs.push(proc)
    activeProcesses.add(proc)

    onStdoutLines(proc.stdout, (rawLine) => {
      const line = rawLine.trimEnd()
      if (!line) return

      if (line.startsWith('[ExtractAudio] Destination:')) {
        completedTracks++
        emitProgressPulse()
        return
      }

      const alreadyMatch = ALREADY_DOWNLOADED_RE.exec(line)
      if (alreadyMatch) {
        alreadyDownloaded.push(alreadyMatch[1])
        completedTracks++
        emitProgressPulse()
      }
      // Per-track % streams are not forwarded — with N parallel workers
      // those pulses would fight each other and make the UI flicker.
    })

    proc.stderr.on('data', (buf: Buffer) => {
      const text = buf.toString().trim()
      if (text) stderrLines.push(text)
    })

    proc.on('close', (code) => {
      activeProcesses.delete(proc)
      if (code !== 0 && code !== null) anyNonZeroExit = true
      closedCount++
      if (closedCount === procs.length) onAllClosed()
    })

    proc.on('error', (err) => {
      activeProcesses.delete(proc)
      if (!cancelledProcesses.has(proc)) {
        win.webContents.send('download:error', { message: `Failed to start yt-dlp: ${err.message}` })
      }
      closedCount++
      if (closedCount === procs.length) cleanupBatchFiles()
    })
  })
}

// ── Spotify batch downloader ──────────────────────────────────────────────────

export function startSpotifyDownload(
  tracks: Array<{ title: string; artist: string }>,
  outputDir: string,
  win: BrowserWindow
): void {
  if (isDownloadBusy()) {
    win.webContents.send('download:error', { message: 'A download is already in progress.' })
    return
  }
  const queries = tracks.map(
    (t) => `ytsearch1:${t.artist ? `${t.artist} - ` : ''}${t.title}`
  )
  runParallelBatch(queries, outputDir, win)
}
