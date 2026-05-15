import { app, dialog } from 'electron'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { basename, extname, join, resolve } from 'node:path'
import { parseFile } from 'music-metadata'
import { getFfmpegPath } from './downloader'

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

    let artworkPath: string | undefined
    const pic = common.picture?.[0]
    if (pic) {
      try {
        artworkPath = cacheArtwork(targetPath, Buffer.from(pic.data), pic.format)
      } catch {
        // artwork cache write failed — continue without it
      }
    }

    const youtubeId = extractYoutubeIdFromMeta(common, native)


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

export function writeAlbumTag(filePath: string, album: string): Promise<void> {
  return new Promise((resolve) => {
    const ext = extname(filePath)
    const tmpPath = filePath.replace(ext, `_tmp${ext}`)
    execFile(getFfmpegPath(), [
      '-i', filePath,
      '-metadata', `album=${album}`,
      '-codec', 'copy',
      '-y',
      tmpPath,
    ], (err) => {
      if (err) { resolve(); return }
      try { renameSync(tmpPath, filePath) } catch {}
      resolve()
    })
  })
}
