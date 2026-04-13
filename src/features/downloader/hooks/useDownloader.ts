import { useCallback, useEffect, useRef, useState } from 'react'
import { useAppStore } from '../../../app/store/useAppStore'
import { localPathToFileUri } from '../../../shared/utils/local-file-uri'
import type { Track } from '../../../shared/types/music'

export type DownloadStatus = 'idle' | 'downloading' | 'done' | 'error'

export interface DownloadState {
  status: DownloadStatus
  percent: number
  speed: string
  eta: string
  errorMessage: string
  /** For playlists: current track index (1-based) */
  playlistIndex?: number
  /** For playlists: total track count */
  playlistCount?: number
  /** How many tracks were successfully added to library */
  tracksAdded: number
  /** Name of the playlist created after a playlist download, if any */
  createdPlaylistName?: string
}

export function useDownloader(outputDir: string) {
  const appendLibraryTracks = useAppStore((s) => s.appendLibraryTracks)
  const createPlaylist = useAppStore((s) => s.createPlaylist)
  const libraryTracks = useAppStore((s) => s.libraryTracks)
  const api = window.downloadAPI

  const [state, setState] = useState<DownloadState>({
    status: 'idle',
    percent: 0,
    speed: '',
    eta: '',
    errorMessage: '',
    tracksAdded: 0,
  })

  const isMounted = useRef(true)
  useEffect(() => {
    isMounted.current = true
    return () => { isMounted.current = false }
  }, [])

  // Accumulate track IDs for the current batch (for playlist → playlist creation)
  const batchTrackIds = useRef<string[]>([])
  const playlistNameRef = useRef<string>('')
  // Pending importFromPath promises — onBatchDone must wait for all of them before
  // creating the playlist, because onDone is async and batch-done arrives before
  // the IPC imports complete.
  const pendingImports = useRef<Promise<void>[]>([])
  // Keep a ref to the latest libraryTracks so we can look up IDs after appendLibraryTracks
  const libraryTracksRef = useRef<Track[]>(libraryTracks)
  useEffect(() => { libraryTracksRef.current = libraryTracks }, [libraryTracks])

  // Register listeners once
  useEffect(() => {
    api.onProgress(({ percent, speed, eta, playlistIndex, playlistCount }) => {
      if (!isMounted.current) return
      setState((s) => ({
        ...s,
        status: 'downloading',
        percent,
        speed,
        eta,
        playlistIndex,
        playlistCount,
      }))
    })

    api.onDone(({ filePath }) => {
      // Always add to library regardless of mount state so the track persists
      const importPromise = (async () => {
        try {
          const meta = await window.libraryAPI.importFromPath(filePath)
          const track: Track = {
            id: `local-${meta.path}`,
            source: 'local',
            title: meta.title,
            artist: meta.artist,
            album: meta.album,
            durationMs: meta.durationMs,
            uri: localPathToFileUri(meta.path),
            localPath: meta.path,
            artworkUrl: meta.artworkPath ? localPathToFileUri(meta.artworkPath) : undefined,
          }
          appendLibraryTracks([track])
          batchTrackIds.current.push(track.id)
        } catch (err) {
          console.error('Failed to add downloaded file to library:', err)
        }

        // Only update UI state if still mounted
        if (isMounted.current) {
          setState((s) => ({
            ...s,
            status: 'done',
            percent: 100,
            tracksAdded: s.tracksAdded + 1,
          }))
        }
      })()
      pendingImports.current.push(importPromise)
    })

    api.onBatchDone(async () => {
      // Wait for all in-flight importFromPath calls to finish before reading batchTrackIds
      await Promise.all(pendingImports.current)
      pendingImports.current = []

      const name = playlistNameRef.current
      const ids = batchTrackIds.current
      if (name && ids.length > 1) {
        createPlaylist(name, ids)
        if (isMounted.current) {
          setState((s) => ({ ...s, createdPlaylistName: name }))
        }
      }
    })

    api.onError(({ message }) => {
      if (!isMounted.current) return
      setState((s) => ({ ...s, status: 'error', errorMessage: message }))
    })

    return () => {
      api.removeAllListeners('download:progress')
      api.removeAllListeners('download:done')
      api.removeAllListeners('download:batch-done')
      api.removeAllListeners('download:error')
    }
  }, [api, appendLibraryTracks, createPlaylist])

  const start = useCallback((url: string, playlistName?: string) => {
    batchTrackIds.current = []
    pendingImports.current = []
    playlistNameRef.current = playlistName ?? ''
    setState({
      status: 'downloading',
      percent: 0,
      speed: '',
      eta: '',
      errorMessage: '',
      playlistIndex: undefined,
      playlistCount: undefined,
      tracksAdded: 0,
    })
    api.start(url, outputDir)
  }, [api, outputDir])

  const cancel = useCallback(() => {
    api.cancel()
    batchTrackIds.current = []
    pendingImports.current = []
    playlistNameRef.current = ''
    setState({
      status: 'idle',
      percent: 0,
      speed: '',
      eta: '',
      errorMessage: '',
      playlistIndex: undefined,
      playlistCount: undefined,
      tracksAdded: 0,
    })
  }, [api])

  const reset = useCallback(() => {
    batchTrackIds.current = []
    pendingImports.current = []
    playlistNameRef.current = ''
    setState({
      status: 'idle',
      percent: 0,
      speed: '',
      eta: '',
      errorMessage: '',
      playlistIndex: undefined,
      playlistCount: undefined,
      tracksAdded: 0,
    })
  }, [])

  return { state, start, cancel, reset }
}
