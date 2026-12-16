import { app, dialog, nativeImage } from 'electron'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { get as httpsGet } from 'node:https'
import { basename, extname, join, resolve } from 'node:path'
import { parseFile } from 'music-metadata'
import { ensureFfmpeg, getFfmpegPath } from './downloader'

const AUDIO_EXTENSIONS = ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac', 'webm']

export interface TrackMeta {
  path: string
  title: string
  artist: string
  album?: string
  durationMs: number
  /** Absolute path to the cached artwork file on disk (persists across sessions) */
  artworkPath?: string
  youtubeId?: string
}

// ── Music app folder ──────────────────────────────────────────────────────────

let customMusicDir: string | null = null

export function setCustomMusicDir(dir: string | null): void {
  customMusicDir = dir
}

export function getMusicAppDir(): string {
  const dir = customMusicDir ?? join(app.getPath('music'), 'MusicApp')
  mkdirSync(dir, { recursive: true })
  return dir
}

/**
 * Returns true if filePath is already inside targetDir.
 * Normalises to forward slashes for reliable cross-platform comparison.
 */
function isInsideDir(filePath: string, targetDir: string): boolean {
  const norm = (p: string) => resolve(p).replace(/\\/g, '/').toLowerCase()
  const file = norm(filePath)
  const dir  = norm(targetDir)
  return file.startsWith(dir.endsWith('/') ? dir : dir + '/')
}

/**
 * Copies srcPath into targetDir and returns the destination path.
 * If a file with the same name already exists at the destination,
 * appends " (1)", " (2)", etc. to avoid overwriting.
 * If srcPath is already inside targetDir, returns srcPath unchanged.
 */
function copyToMusicDir(srcPath: string): string {
  const musicDir = getMusicAppDir()

  if (isInsideDir(srcPath, musicDir)) {
    return srcPath
  }

  const ext = extname(srcPath)
  const base = basename(srcPath, ext)
  let destPath = join(musicDir, basename(srcPath))

  if (existsSync(destPath)) {
    let i = 1
    do {
      destPath = join(musicDir, `${base} (${i})${ext}`)
      i++
    } while (existsSync(destPath))
  }

  copyFileSync(srcPath, destPath)
  return destPath
}

// ── Artwork cache ─────────────────────────────────────────────────────────────

function getArtworkCacheDir(): string {
  const dir = join(app.getPath('userData'), 'artwork-cache')
  mkdirSync(dir, { recursive: true })
  return dir
}

function cacheArtwork(trackPath: string, data: Buffer, mimeType: string): string {
  const ext = mimeType.split('/')[1]?.replace('jpeg', 'jpg') ?? 'jpg'
  const hash = createHash('sha1').update(trackPath).digest('hex')
  const cachePath = join(getArtworkCacheDir(), `${hash}.${ext}`)
  if (!existsSync(cachePath)) {
    writeFileSync(cachePath, data)
  }
  return cachePath
}

// ── iTunes artwork fetch ──────────────────────────────────────────────────────

function fetchBuffer(url: string, timeoutMs: number): Promise<Buffer | null> {
  return new Promise((resolve) => {
    let done = false
    const finish = (val: Buffer | null) => { if (!done) { done = true; resolve(val) } }
    const timer = setTimeout(() => finish(null), timeoutMs)

    httpsGet(url, (res) => {
      if (res.statusCode === 301 || res.statusCode === 302) {
        clearTimeout(timer)
        const loc = res.headers.location
        if (loc) fetchBuffer(loc, timeoutMs).then(finish)
        else finish(null)
        return
      }
      if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300) {
        clearTimeout(timer); finish(null); return
      }
      const chunks: Buffer[] = []
      res.on('data', (c: Buffer) => chunks.push(c))
      res.on('end', () => { clearTimeout(timer); finish(Buffer.concat(chunks)) })
      res.on('error', () => { clearTimeout(timer); finish(null) })
    }).on('error', () => { clearTimeout(timer); finish(null) })
  })
}

async function fetchItunesArtwork(artist: string, title: string): Promise<Buffer | null> {
  try {
    const query = encodeURIComponent(`${artist} ${title}`)
    const searchUrl = `https://itunes.apple.com/search?term=${query}&entity=song&limit=1&media=music`
    const searchBuf = await fetchBuffer(searchUrl, 3000)
    if (!searchBuf) return null
    const json = JSON.parse(searchBuf.toString('utf8'))
    const artworkUrl100 = json.results?.[0]?.artworkUrl100 as string | undefined
    if (!artworkUrl100) return null
    return fetchBuffer(artworkUrl100.replace('100x100bb', '600x600bb'), 4000)
  } catch {
    return null
  }
}

// ── Dominant color extraction ─────────────────────────────────────────────────

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255, gn = g / 255, bn = b / 255
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn)
  const d = max - min
  let h = 0
  if (d > 0) {
    if (max === rn) h = ((gn - bn) / d + 6) % 6
    else if (max === gn) h = (bn - rn) / d + 2
    else h = (rn - gn) / d + 4
    h /= 6
  }
  return [h, max > 0 ? d / max : 0, max]
}

function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const i = Math.floor(h * 6) % 6
  const f = h * 6 - Math.floor(h * 6)
  const p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s)
  let r: number, g: number, b: number
  switch (i) {
    case 0: r = v; g = t; b = p; break
    case 1: r = q; g = v; b = p; break
    case 2: r = p; g = v; b = t; break
    case 3: r = p; g = q; b = v; break
    case 4: r = t; g = p; b = v; break
    default: r = v; g = p; b = q; break
  }
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)]
}

/** Extracts the most vibrant color from a cached artwork image file. Returns hex string or null. */
export function getDominantColor(artworkPath: string): string | null {
  try {
    const img = nativeImage.createFromPath(artworkPath)
    if (img.isEmpty()) return null

    const small = img.resize({ width: 64, height: 64 })
    const bmp = small.toBitmap() // BGRA

    let rW = 0, gW = 0, bW = 0, totalW = 0

    for (let i = 0; i + 3 < bmp.length; i += 4) {
      const b = bmp[i]!, g = bmp[i + 1]!, r = bmp[i + 2]!, a = bmp[i + 3]!
      if (a < 128) continue
      const [, s, v] = rgbToHsv(r, g, b)
      if (v < 0.1 || v > 0.97) continue
      const w = s * s * v
      if (w < 0.04) continue
      rW += r * w; gW += g * w; bW += b * w; totalW += w
    }

    if (totalW < 1) return null

    const r = rW / totalW, g = gW / totalW, b = bW / totalW
    const [h, s] = rgbToHsv(r, g, b)
    if (s < 0.15) return null

    const [fr, fg, fb] = hsvToRgb(h, Math.min(1, s * 1.4), 0.85)
    return `#${fr.toString(16).padStart(2, '0')}${fg.toString(16).padStart(2, '0')}${fb.toString(16).padStart(2, '0')}`
  } catch {
    return null
  }
}

// ── Metadata ──────────────────────────────────────────────────────────────────

function titleFromPath(filePath: string): string {
  const fileName = filePath.split(/[\\/]/).pop() ?? filePath
  return fileName.replace(/\.[^/.]+$/, '').replace(/_/g, ' ').trim() || fileName
}

function cleanTitle(raw: string): string {
  return raw
    .replace(/[\x00-\x1F\x7F]/g, '')   // strip control chars / null bytes from ID3 tags
    .replace(/_/g, ' ')
    .replace(/\s*[|\/\\]\s*/g, ' - ')
    // Remove () or [] blocks that contain known YT/promo keywords
    .replace(/\s*[\(\[][^\)\]]*(?:official|oficial|lyric|video|audio|visualizer|hd|hq|4k|mv|vevo|clip|explicit|clean|remix|version|edit|m[uú]sica?)s?[^\)\]]*[\)\]]\s*/gi, '')
    // Remove trailing standalone promo keywords preceded by at least one separator
    .replace(/[\s–—-]+(?:official(?:\s+(?:music\s+)?(?:video|audio))?|oficial(?:\s+(?:music\s+)?(?:video|audio))?|lyric\s+video|visualizer|mv)\s*$/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

const YT_ID_RE = /(?:youtube\.com\/watch\?v=|youtu\.be\/|[?&]v=|watch\?v=)([A-Za-z0-9_-]{11})/

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractYoutubeIdFromMeta(common: any, native: Record<string, any[]>): string | undefined {
  const candidates: string[] = []

  // common.comment is string[]
  if (Array.isArray(common.comment)) {
    for (const c of common.comment) {
      if (typeof c === 'string') candidates.push(c)
      else if (c?.text) candidates.push(c.text)
    }
  }

  const nativeTags = native['ID3v2.4'] ?? native['ID3v2.3'] ?? native['ID3v2.2'] ?? []
  for (const tag of nativeTags) {
    if (typeof tag.value === 'string') candidates.push(tag.value)
    else if (tag.value?.text) candidates.push(tag.value.text)
  }

  for (const s of candidates) {
    const m = YT_ID_RE.exec(s)
    if (m) return m[1]
  }
  return undefined
}

/** Reads only the YouTube ID from a file's ID3 tags — no copy, no artwork. */
export async function readYoutubeId(filePath: string): Promise<string | undefined> {
  try {
    const { common, native } = await parseFile(filePath, { skipCovers: true, duration: false })
    return extractYoutubeIdFromMeta(common, native)
  } catch { return undefined }
}

/**
 * Copies the file to the MusicApp folder (if not already there),
 * then reads its metadata and caches artwork.
 */
async function readMeta(filePath: string): Promise<TrackMeta> {
  // Copy to music dir first — all library tracks live in the same folder
  let targetPath = filePath
  try {
    targetPath = copyToMusicDir(filePath)
  } catch (err) {
    console.warn('[library] copy failed, importing from original path:', err)
  }

  try {
    const { common, format, native } = await parseFile(targetPath, { skipCovers: false, duration: true })

    const youtubeId = extractYoutubeIdFromMeta(common, native)

    let artworkPath: string | undefined

    // For YouTube downloads, try iTunes for proper album art (yt-dlp embeds video thumbnails)
    if (youtubeId && common.artist?.trim() && common.title?.trim()) {
      const hash = createHash('sha1').update(targetPath).digest('hex')
      const artDir = getArtworkCacheDir()
      const existing = ['jpg', 'png'].map(ext => join(artDir, `${hash}.${ext}`)).find(p => existsSync(p))
      if (existing) {
        artworkPath = existing
      } else {
        const itunesBuf = await fetchItunesArtwork(common.artist.trim(), common.title.trim())
        if (itunesBuf) {
          try { artworkPath = cacheArtwork(targetPath, itunesBuf, 'image/jpeg') } catch { }
        }
      }
    }

    // Fall back to embedded thumbnail
    if (!artworkPath) {
      const pic = common.picture?.[0]
      if (pic) {
        try {
          artworkPath = cacheArtwork(targetPath, Buffer.from(pic.data), pic.format)
        } catch { }
      }
    }


    return {
      path: targetPath,
      title: cleanTitle(common.title?.trim() || titleFromPath(targetPath)),
      artist: common.artist?.trim() || 'Unknown artist',
      album: common.album?.trim() || undefined,
      durationMs: format.duration ? Math.floor(format.duration * 1000) : 0,
      artworkPath,
      youtubeId,
    }
  } catch {
    return {
      path: targetPath,
      title: cleanTitle(titleFromPath(targetPath)),
      artist: 'Unknown artist',
      durationMs: 0,
    }
  }
}

export async function importFromPath(filePath: string): Promise<TrackMeta> {
  return readMeta(filePath)
}

export async function pickAndImportFiles(): Promise<TrackMeta[]> {
  const { filePaths, canceled } = await dialog.showOpenDialog({
    title: 'Add songs',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Audio Files', extensions: AUDIO_EXTENSIONS }],
  })

  if (canceled || filePaths.length === 0) return []

  return Promise.all(filePaths.map(readMeta))
}

// ── Playlist covers ───────────────────────────────────────────────────────────

export async function pickAndSavePlaylistCover(): Promise<string | null> {
  const { filePaths, canceled } = await dialog.showOpenDialog({
    title: 'Choose cover image',
    properties: ['openFile'],
    filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif'] }],
  })

  if (canceled || filePaths.length === 0) return null

  const coversDir = join(app.getPath('userData'), 'playlist-covers')
  mkdirSync(coversDir, { recursive: true })

  const ext = extname(filePaths[0])
  const hash = createHash('sha1').update(filePaths[0] + Date.now().toString()).digest('hex')
  const destPath = join(coversDir, `${hash}${ext}`)
  copyFileSync(filePaths[0], destPath)
  return destPath
}

// ── Album tag writing ────────────────────────────────────────────────────────

/**
 * Rewrites the album tag in place. ffmpeg writes to a temp file OUTSIDE the
 * music folder (a leftover `_tmp.mp3` there used to be imported as a duplicate
 * track), which then replaces the original. Rejects on failure so the UI
 * doesn't report a save that didn't happen.
 */
export async function writeAlbumTag(filePath: string, album: string): Promise<void> {
  await ensureFfmpeg()
  const tmpDir = join(app.getPath('userData'), 'tag-tmp')
  mkdirSync(tmpDir, { recursive: true })
  const tmpPath = join(tmpDir, `${createHash('sha1').update(filePath + Date.now()).digest('hex')}${extname(filePath)}`)

  try {
    await new Promise<void>((resolve, reject) => {
      execFile(getFfmpegPath(), [
        '-i', filePath,
        '-metadata', `album=${album}`,
        '-codec', 'copy',
        '-y',
        tmpPath,
      ], (err) => (err ? reject(err) : resolve()))
    })
    await replaceFile(tmpPath, filePath)
  } finally {
    try { rmSync(tmpPath, { force: true }) } catch { /* already moved */ }
  }
}

/** Moves src over dest. Retries while dest is locked (e.g. being played); falls back to copy across drives. */
async function replaceFile(src: string, dest: string): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      renameSync(src, dest)
      return
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code
      if (code === 'EXDEV') {
        copyFileSync(src, dest)
        return
      }
      if (attempt >= 10 || (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES')) throw err
      await new Promise((r) => setTimeout(r, 200))
    }
  }
}
