import { dialog } from 'electron'
import { parseFile } from 'music-metadata'

const AUDIO_EXTENSIONS = ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac', 'webm']

export interface TrackMeta {
  path: string
  title: string
  artist: string
  album?: string
  durationMs: number
  artworkDataUrl?: string
}

function titleFromPath(filePath: string): string {
  const fileName = filePath.split(/[\\/]/).pop() ?? filePath
  return fileName.replace(/\.[^/.]+$/, '').replace(/_/g, ' ').trim() || fileName
}

function cleanTitle(raw: string): string {
  return raw
    .replace(/_/g, ' ')
    .replace(/\s*[|\/\\]\s*/g, ' - ')
    .replace(/\s*[\(\[][^\)\]]*(?:official|oficial|lyric|video|audio|visualizer|hd|hq|4k|mv|vevo|clip|explicit|clean|remix|version|edit|m[uú]sica?)s?[^\)\]]*[\)\]]\s*/gi, '')
    .replace(/\s*[-–—]?\s*\b(?:video\s*oficial|oficial\s*video|official\s*(?:music\s*)?video|official\s*(?:music\s*)?audio|lyric\s*video|visualizer|oficial|official|mv)\s*$/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

async function readMeta(filePath: string): Promise<TrackMeta> {
  try {
    const { common, format } = await parseFile(filePath, { skipCovers: false, duration: true })

    let artworkDataUrl: string | undefined
    const pic = common.picture?.[0]
    if (pic) {
      const b64 = Buffer.from(pic.data).toString('base64')
      artworkDataUrl = `data:${pic.format};base64,${b64}`
    }

    return {
      path: filePath,
      title: cleanTitle(common.title?.trim() || titleFromPath(filePath)),
      artist: common.artist?.trim() || 'Unknown artist',
      album: common.album?.trim() || undefined,
      durationMs: format.duration ? Math.floor(format.duration * 1000) : 0,
      artworkDataUrl,
    }
  } catch {
    return {
      path: filePath,
      title: cleanTitle(titleFromPath(filePath)),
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
