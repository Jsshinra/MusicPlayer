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
})

// Playlist API
contextBridge.exposeInMainWorld('playlistAPI', {
  pickCover: (): Promise<string | null> => ipcRenderer.invoke('playlist:pick-cover'),
})

// Typed download API
contextBridge.exposeInMainWorld('downloadAPI', {
  checkDeps: (): Promise<{ ytdlp: boolean; ffmpeg: boolean }> =>
    ipcRenderer.invoke('download:check-deps'),

  getMusicDir: (): Promise<string> =>
    ipcRenderer.invoke('download:get-music-dir'),

  start: (url: string, outputDir: string): void =>
    ipcRenderer.send('download:start', { url, outputDir }),

  cancel: (): void =>
    ipcRenderer.send('download:cancel'),

  onProgress: (cb: (data: { percent: number; speed: string; eta: string }) => void) => {
    ipcRenderer.on('download:progress', (_e, data) => cb(data))
  },

  onDone: (cb: (data: { filePath: string }) => void) => {
    ipcRenderer.on('download:done', (_e, data) => cb(data))
  },

  onError: (cb: (data: { message: string }) => void) => {
    ipcRenderer.on('download:error', (_e, data) => cb(data))
  },

  removeAllListeners: (channel: 'download:progress' | 'download:done' | 'download:error') => {
    ipcRenderer.removeAllListeners(channel)
  },
})
