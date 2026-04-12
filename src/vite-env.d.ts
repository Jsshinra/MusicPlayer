/// <reference types="vite/client" />

interface TrackMeta {
  path: string
  title: string
  artist: string
  album?: string
  durationMs: number
  artworkPath?: string
}

interface Window {
  fileUtils: {
    getPathForFile(file: File): string
  }
  electronStore: {
    getItem(key: string): string | null
    setItem(key: string, value: string): void
    removeItem(key: string): void
  }
  libraryAPI: {
    pickFiles(): Promise<TrackMeta[]>
    importFromPath(filePath: string): Promise<TrackMeta>
  }
  playlistAPI: {
    pickCover(): Promise<string | null>
  }
  downloadAPI: {
    checkDeps(): Promise<{ ytdlp: boolean; ffmpeg: boolean }>
    getMusicDir(): Promise<string>
    start(url: string, outputDir: string): void
    cancel(): void
    onProgress(cb: (data: { percent: number; speed: string; eta: string; playlistIndex?: number; playlistCount?: number }) => void): void
    onDone(cb: (data: { filePath: string }) => void): void
    onError(cb: (data: { message: string }) => void): void
    removeAllListeners(channel: 'download:progress' | 'download:done' | 'download:error'): void
  }
}
