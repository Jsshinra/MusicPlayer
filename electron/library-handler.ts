import { app, dialog } from 'electron'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { basename, extname, join, resolve } from 'node:path'
import { parseFile } from 'music-metadata'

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
    const { common, format } = await parseFile(targetPath, { skipCovers: false, duration: true })

    let artworkPath: string | undefined
    const pic = common.picture?.[0]
    if (pic) {
      try {
        artworkPath = cacheArtwork(targetPath, Buffer.from(pic.data), pic.format)
      } catch {
        // artwork cache write failed — continue without it
      }
    }

    // yt-dlp embeds the YouTube URL in the comment or purl tag
    const ytUrlSources = [
      common.comment,
      (common as Record<string, unknown>).purl as string | undefined,
    ]
    let youtubeId: string | undefined
    for (const src of ytUrlSources) {
      if (!src) continue
      const match = /(?:youtube\.com\/watch\?v=|youtu\.be\/)([A-Za-z0-9_-]{11})/.exec(src)
      if (match) { youtubeId = match[1]; break }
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
