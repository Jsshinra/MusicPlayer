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
  checkPaths: (paths: string[]): Promise<string[]> => ipcRenderer.invoke('library:check-paths', paths),
  deleteFile: (filePath: string): Promise<void> => ipcRenderer.invoke('library:delete-file', filePath),
  scanMusicDir: (): Promise<string[]> => ipcRenderer.invoke('library:scan-music-dir'),
  getMusicDir: (): Promise<string> => ipcRenderer.invoke('library:get-music-dir'),
  pickMusicDir: (): Promise<{ newDir: string; oldDir: string } | null> => ipcRenderer.invoke('library:pick-music-dir'),
  resetMusicDir: (): Promise<{ newDir: string; oldDir: string }> => ipcRenderer.invoke('library:reset-music-dir'),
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

  start: (url: string, outputDir: string): void =>
    ipcRenderer.send('download:start', { url, outputDir }),

  cancel: (): void =>
    ipcRenderer.send('download:cancel'),

  startSpotify: (tracks: Array<{ title: string; artist: string }>, outputDir: string): void =>
    ipcRenderer.send('download:start-spotify', { tracks, outputDir }),

  onProgress: (cb: (data: { percent: number; speed: string; eta: string }) => void) => {
    ipcRenderer.on('download:progress', (_e, data) => cb(data))
  },

  onDone: (cb: (data: { filePath: string }) => void) => {
    ipcRenderer.on('download:done', (_e, data) => cb(data))
  },

  onBatchDone: (cb: (data: { count: number }) => void) => {
    ipcRenderer.on('download:batch-done', (_e, data) => cb(data))
  },

  onError: (cb: (data: { message: string }) => void) => {
    ipcRenderer.on('download:error', (_e, data) => cb(data))
  },

  removeAllListeners: (channel: 'download:progress' | 'download:done' | 'download:batch-done' | 'download:error') => {
    ipcRenderer.removeAllListeners(channel)
  },
})
