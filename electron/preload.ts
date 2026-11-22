import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { TrackMeta } from './library-handler'

// Generic ipcRenderer (kept for compatibility)
contextBridge.exposeInMainWorld('ipcRenderer', {
  on(...args: Parameters<typeof ipcRenderer.on>) {
    const [channel, listener] = args
    return ipcRenderer.on(channel, (event, ...args) => listener(event, ...args))
  },
  off(...args: Parameters<typeof ipcRenderer.off>) {
    const [channel, ...omit] = args
    return ipcRenderer.off(channel, ...omit)
  },
  send(...args: Parameters<typeof ipcRenderer.send>) {
    const [channel, ...omit] = args
    return ipcRenderer.send(channel, ...omit)
  },
  invoke(...args: Parameters<typeof ipcRenderer.invoke>) {
    const [channel, ...omit] = args
    return ipcRenderer.invoke(channel, ...omit)
  },
})

// Synchronous file-based store — not tied to dev server port/origin
// Uses ipcRenderer.sendSync so reads/writes are guaranteed before JS continues
contextBridge.exposeInMainWorld('electronStore', {
  getItem: (key: string): string | null =>
    ipcRenderer.sendSync('store:get', key) as string | null,
  setItem: (key: string, value: string): void => {
    ipcRenderer.sendSync('store:set', key, value)
  },
  removeItem: (key: string): void => {
    ipcRenderer.sendSync('store:remove', key)
  },
})

// File utilities — exposes webUtils.getPathForFile for drag-and-drop
contextBridge.exposeInMainWorld('fileUtils', {
  getPathForFile: (file: File): string => {
    try {
      return webUtils.getPathForFile(file)
    } catch {
      return ''
    }
  },
})

// Library API
contextBridge.exposeInMainWorld('libraryAPI', {
  pickFiles: (): Promise<TrackMeta[]> => ipcRenderer.invoke('library:pick-files'),
  importFromPath: (filePath: string): Promise<TrackMeta> => ipcRenderer.invoke('library:import-from-path', filePath),
  writeAlbumTag: (filePath: string, album: string): Promise<void> => ipcRenderer.invoke('library:write-album-tag', filePath, album),
  readYoutubeId: (filePath: string): Promise<string | undefined> => ipcRenderer.invoke('library:read-youtube-id', filePath),
  checkPaths: (paths: string[]): Promise<string[]> => ipcRenderer.invoke('library:check-paths', paths),
  getFileTimes: (paths: string[]): Promise<Record<string, number>> => ipcRenderer.invoke('library:get-file-times', paths),
  deleteFile: (filePath: string): Promise<void> => ipcRenderer.invoke('library:delete-file', filePath),
  scanMusicDir: (): Promise<string[]> => ipcRenderer.invoke('library:scan-music-dir'),
  getMusicDir: (): Promise<string> => ipcRenderer.invoke('library:get-music-dir'),
  pickMusicDir: (): Promise<{ newDir: string; oldDir: string } | null> => ipcRenderer.invoke('library:pick-music-dir'),
  resetMusicDir: (): Promise<{ newDir: string; oldDir: string }> => ipcRenderer.invoke('library:reset-music-dir'),
  getDominantColor: (artworkUrl: string): Promise<string | null> => ipcRenderer.invoke('library:get-dominant-color', artworkUrl),
  onFileDeleted: (cb: (data: { filePath: string }) => void): void => {
    ipcRenderer.on('library:file-deleted', (_e, data) => cb(data))
  },
  removeFileDeletedListener: (): void => {
    ipcRenderer.removeAllListeners('library:file-deleted')
  },
})

// Media keys API
contextBridge.exposeInMainWorld('mediaAPI', {
  onPlayPause: (cb: () => void) => ipcRenderer.on('media:play-pause', cb),
  onNext:      (cb: () => void) => ipcRenderer.on('media:next', cb),
  onPrevious:  (cb: () => void) => ipcRenderer.on('media:previous', cb),
  onPause:     (cb: () => void) => ipcRenderer.on('media:pause', cb),
  removeAllListeners: () => {
    ipcRenderer.removeAllListeners('media:play-pause')
    ipcRenderer.removeAllListeners('media:next')
    ipcRenderer.removeAllListeners('media:previous')
    ipcRenderer.removeAllListeners('media:pause')
  },
})

// Playlist API
contextBridge.exposeInMainWorld('playlistAPI', {
  pickCover: (): Promise<string | null> => ipcRenderer.invoke('playlist:pick-cover'),
})

// WiFi sync — main forwards the phone's payload; the renderer merges it into the store
contextBridge.exposeInMainWorld('syncAPI', {
  onMergeRequest: (handler: (payload: unknown) => unknown | Promise<unknown>): (() => void) => {
    const listener = async (_e: Electron.IpcRendererEvent, { requestId, payload }: { requestId: number; payload: unknown }) => {
      try {
        ipcRenderer.send('sync:merge-response', { requestId, result: await handler(payload) })
      } catch (err) {
        ipcRenderer.send('sync:merge-response', { requestId, error: (err as Error).message })
      }
    }
    ipcRenderer.on('sync:merge-request', listener)
    return () => { ipcRenderer.removeListener('sync:merge-request', listener) }
  },
})

// Lyrics (LRCLIB) — fetched and cached in the main process
contextBridge.exposeInMainWorld('lyricsAPI', {
  get: (req: { title: string; artist: string; album?: string; durationMs: number }) =>
    ipcRenderer.invoke('lyrics:get', req),
})

// WiFi share API — spins up a tiny HTTP server on the LAN so the mobile
// companion app can pull the library across WiFi.
interface ShareSessionDTO {
  port: number
  token: string
  startedAt: number
  host: string | null
}
contextBridge.exposeInMainWorld('wifiShareAPI', {
  start: (): Promise<ShareSessionDTO> => ipcRenderer.invoke('wifi-share:start'),
  stop:  (): Promise<void> => ipcRenderer.invoke('wifi-share:stop'),
  status: (): Promise<ShareSessionDTO | null> => ipcRenderer.invoke('wifi-share:status'),
})

// Voice API — Whisper (offline, runs in main process via onnxruntime-node)
contextBridge.exposeInMainWorld('voiceAPI', {
  isLoaded: (): Promise<boolean> =>
    ipcRenderer.invoke('whisper:is-loaded'),

  load: (): Promise<void> =>
    ipcRenderer.invoke('whisper:load'),

  transcribe: (audioData: number[], language: string): Promise<string> =>
    ipcRenderer.invoke('whisper:transcribe', { audioData, language }),

  onProgress: (cb: (data: { status: string; file?: string; progress?: number }) => void): void => {
    ipcRenderer.on('whisper:progress', (_e, data) => cb(data))
  },

  removeProgressListeners: (): void => {
    ipcRenderer.removeAllListeners('whisper:progress')
  },

  registerShortcut: (key: string): void => {
    ipcRenderer.send('voice:register-shortcut', key)
  },

  unregisterShortcut: (): void => {
    ipcRenderer.send('voice:unregister-shortcut')
  },

  onTrigger: (cb: () => void): void => {
    ipcRenderer.on('voice:trigger', cb)
  },

  removeTriggerListener: (): void => {
    ipcRenderer.removeAllListeners('voice:trigger')
  },
})

// Discord Rich Presence API
contextBridge.exposeInMainWorld('discordAPI', {
  update: (track: { title: string; artist?: string; progressMs: number; durationMs: number; youtubeId?: string } | null, playing: boolean): void => {
    ipcRenderer.send('discord:update', { track, playing })
  },
  setEnabled: (value: boolean): void => {
    ipcRenderer.send('discord:set-enabled', value)
  },
  setView: (view: string, playlistName?: string): void => {
    ipcRenderer.send('discord:set-view', { view, playlistName })
  },
  onReconnected: (cb: () => void): void => {
    ipcRenderer.on('discord:reconnected', cb)
  },
  removeReconnectedListener: (): void => {
    ipcRenderer.removeAllListeners('discord:reconnected')
  },
})

// Mix (YouTube Radio) API
contextBridge.exposeInMainWorld('mixAPI', {
  start: (videoId: string, outputDir: string, knownIds: string[]): void => {
    ipcRenderer.send('mix:start', { videoId, outputDir, knownIds })
  },
  cancel: (): void => { ipcRenderer.send('mix:cancel') },
  onProgress: (cb: (data: { done: number; total: number; stage: string }) => void): void => {
    ipcRenderer.on('mix:progress', (_e, data) => cb(data))
  },
  onTrackReady: (cb: (data: { filePath: string }) => void): void => {
    ipcRenderer.on('mix:track-ready', (_e, data) => cb(data))
  },
  onDone: (cb: (data: { count: number }) => void): void => {
    ipcRenderer.on('mix:done', (_e, data) => cb(data))
  },
  onError: (cb: (msg: string) => void): void => {
    ipcRenderer.on('mix:error', (_e, msg) => cb(msg))
  },
  removeAllListeners: (): void => {
    ;['mix:progress', 'mix:track-ready', 'mix:done', 'mix:error'].forEach((ch) =>
      ipcRenderer.removeAllListeners(ch)
    )
  },
})

// Radio API
contextBridge.exposeInMainWorld('radioAPI', {
  resolveSeed: (title: string, artist: string): Promise<string | null> =>
    ipcRenderer.invoke('radio:resolve-seed', { title, artist }),
  getMixIds: (seedId: string): Promise<Array<{ id: string; title: string; uploader: string }>> =>
    ipcRenderer.invoke('radio:get-mix-ids', { seedId }),
  downloadTrack: (videoId: string, outputDir: string): void => {
    ipcRenderer.send('radio:download-track', { videoId, outputDir })
  },
  cancel: (): void => { ipcRenderer.send('radio:cancel') },
  onTrackReady: (cb: (data: { filePath: string; youtubeId: string }) => void): void => {
    ipcRenderer.on('radio:track-ready', (_e, data) => cb(data))
  },
  onDownloadDone: (cb: () => void): void => {
    ipcRenderer.on('radio:download-done', cb)
  },
  removeAllListeners: (): void => {
    ipcRenderer.removeAllListeners('radio:track-ready')
    ipcRenderer.removeAllListeners('radio:download-done')
  },
})

// Auto-updater API
contextBridge.exposeInMainWorld('updaterAPI', {
  onUpdateAvailable: (cb: () => void): void => {
    ipcRenderer.on('updater:update-available', cb)
  },
  onUpdateDownloaded: (cb: () => void): void => {
    ipcRenderer.on('updater:update-downloaded', cb)
  },
  onError: (cb: (msg: string) => void): void => {
    ipcRenderer.on('updater:error', (_e, msg) => cb(msg))
  },
  install: (): void => {
    ipcRenderer.send('updater:install')
  },
  removeAllListeners: (): void => {
    ipcRenderer.removeAllListeners('updater:update-available')
    ipcRenderer.removeAllListeners('updater:update-downloaded')
    ipcRenderer.removeAllListeners('updater:error')
  },
})

// Mini player API
contextBridge.exposeInMainWorld('miniPlayerAPI', {
  open: (): void => ipcRenderer.send('mini-player:open'),
  close: (): void => ipcRenderer.send('mini-player:close'),
  sendState: (state: unknown): void => ipcRenderer.send('mini-player:state', state),
  sendCommand: (cmd: unknown): void => ipcRenderer.send('mini-player:command', cmd),
  onState: (cb: (state: unknown) => void): void => {
    ipcRenderer.on('mini-player:state', (_e, state) => cb(state))
  },
  onCommand: (cb: (cmd: unknown) => void): void => {
    ipcRenderer.on('mini-player:command', (_e, cmd) => cb(cmd))
  },
  onClosed: (cb: () => void): void => {
    ipcRenderer.on('mini-player:closed', cb)
  },
  removeAllListeners: (): void => {
    ipcRenderer.removeAllListeners('mini-player:state')
    ipcRenderer.removeAllListeners('mini-player:command')
    ipcRenderer.removeAllListeners('mini-player:closed')
  },
})

// Shell API — open URLs in the system default browser
contextBridge.exposeInMainWorld('shellAPI', {
  openExternal: (url: string): void => {
    ipcRenderer.send('shell:open-external', url)
  },
})

// Spotify API
contextBridge.exposeInMainWorld('spotifyAPI', {
  scrapePlaylist: (url: string) =>
    ipcRenderer.invoke('spotify:scrape-playlist', url),
})

// Typed download API
contextBridge.exposeInMainWorld('downloadAPI', {
  checkDeps: (): Promise<{ ytdlp: boolean; ffmpeg: boolean }> =>
    ipcRenderer.invoke('download:check-deps'),

  getMusicDir: (): Promise<string> =>
    ipcRenderer.invoke('download:get-music-dir'),

  search: (query: string, count: number) =>
    ipcRenderer.invoke('download:search', { query, count }),

  searchPlaylists: (query: string, count: number) =>
    ipcRenderer.invoke('download:search-playlists', { query, count }),

  searchAlbumTracklist: (artist: string, album: string) =>
    ipcRenderer.invoke('download:search-album-tracklist', { artist, album }),

  start: (url: string, outputDir: string): void =>
    ipcRenderer.send('download:start', { url, outputDir }),

  cancel: (): void =>
    ipcRenderer.send('download:cancel'),

  startSpotify: (tracks: Array<{ title: string; artist: string }>, outputDir: string): void =>
    ipcRenderer.send('download:start-spotify', { tracks, outputDir }),

  startBatchUrls: (urls: string[], outputDir: string): void =>
    ipcRenderer.send('download:start-batch-urls', { urls, outputDir }),

  // Each on* returns an unsubscribe function that removes only that listener —
  // several components listen to these channels at the same time.
  onProgress: (cb: (data: { percent: number; speed: string; eta: string }) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, data: { percent: number; speed: string; eta: string }) => cb(data)
    ipcRenderer.on('download:progress', listener)
    return () => { ipcRenderer.removeListener('download:progress', listener) }
  },

  onDone: (cb: (data: { filePath: string }) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, data: { filePath: string }) => cb(data)
    ipcRenderer.on('download:done', listener)
    return () => { ipcRenderer.removeListener('download:done', listener) }
  },

  onBatchDone: (cb: (data: { count: number }) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, data: { count: number }) => cb(data)
    ipcRenderer.on('download:batch-done', listener)
    return () => { ipcRenderer.removeListener('download:batch-done', listener) }
  },

  onError: (cb: (data: { message: string }) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, data: { message: string }) => cb(data)
    ipcRenderer.on('download:error', listener)
    return () => { ipcRenderer.removeListener('download:error', listener) }
  },

  removeAllListeners: (channel: 'download:progress' | 'download:done' | 'download:batch-done' | 'download:error') => {
    ipcRenderer.removeAllListeners(channel)
  },
})
