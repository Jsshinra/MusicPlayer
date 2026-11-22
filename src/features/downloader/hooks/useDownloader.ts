import { useCallback, useEffect, useId, useRef, useState } from 'react'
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
  playlistIndex?: number
  playlistCount?: number
  tracksAdded: number
  createdPlaylistName?: string
}

const IDLE_STATE: DownloadState = {
  status: 'idle',
  percent: 0,
  speed: '',
  eta: '',
  errorMessage: '',
  playlistIndex: undefined,
  playlistCount: undefined,
  tracksAdded: 0,
}

let activeOwnerId: string | null = null

export function useDownloader() {
  const api = window.downloadAPI
  const instanceId = useId()

  const [state, setState] = useState<DownloadState>(IDLE_STATE)

  const isMounted        = useRef(true)
  // Set synchronously on start so a double click can't launch a second download
  const isStartingOrRunning = useRef(false)
  const pendingPlaylistId = useRef<string | null>(null)
  const pendingImports   = useRef<Promise<void>[]>([])

  useEffect(() => {
    isMounted.current = true
    return () => { isMounted.current = false }
  }, [])

  useEffect(() => {
    const offProgress = api.onProgress(({ percent, speed, eta, playlistIndex, playlistCount }) => {
      if (!isMounted.current || activeOwnerId !== instanceId) return
      setState((s) => ({ ...s, status: 'downloading', percent, speed, eta, playlistIndex, playlistCount }))
    })

    const offDone = api.onDone(({ filePath }) => {
      if (activeOwnerId !== instanceId) return

      const playlistIdAtEvent = pendingPlaylistId.current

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
            youtubeId: meta.youtubeId,
          }

          useAppStore.getState().appendLibraryTracks([track])

          if (playlistIdAtEvent) {
            useAppStore.getState().appendTrackToPlaylist(playlistIdAtEvent, track.id)
          }
        } catch (err) {
          console.error('Failed to add downloaded file to library:', err)
        }

        if (isMounted.current) {
          setState((s) => ({ ...s, status: 'done', percent: 100, tracksAdded: s.tracksAdded + 1 }))
        }
      })()

      pendingImports.current.push(importPromise)
    })

    const finalizePlaylist = async (playlistId: string | null) => {
      await Promise.all(pendingImports.current)
      pendingImports.current = []

      if (!playlistId) return

      const playlist = useAppStore.getState().playlists.find((p) => p.id === playlistId)
      if (!playlist || playlist.trackIds.length === 0) {
        useAppStore.getState().deletePlaylist(playlistId)
        return
      }

      if (isMounted.current) {
        setState((s) => ({ ...s, createdPlaylistName: playlist.name }))
      }
    }

    const offBatchDone = api.onBatchDone(async () => {
      if (activeOwnerId !== instanceId) return
      isStartingOrRunning.current = false
      const playlistId = pendingPlaylistId.current
      pendingPlaylistId.current = null
      await finalizePlaylist(playlistId)
    })

    const offError = api.onError(({ message }) => {
      if (activeOwnerId !== instanceId) return
      isStartingOrRunning.current = false
      const playlistId = pendingPlaylistId.current
      pendingPlaylistId.current = null

      finalizePlaylist(playlistId).then(() => {
        if (!isMounted.current) return
        setState((s) => ({ ...s, status: 'error', errorMessage: message }))
      })
    })

    return () => {
      offProgress()
      offDone()
      offBatchDone()
      offError()
    }
  }, [api, instanceId])

  const start = useCallback(async (url: string, playlistName?: string) => {
    if (isStartingOrRunning.current) return
    isStartingOrRunning.current = true
    activeOwnerId = instanceId
    pendingImports.current = []

    if (playlistName?.trim()) {
      const id = crypto.randomUUID()
      pendingPlaylistId.current = id
      useAppStore.getState().createPlaylist(playlistName.trim(), [], undefined, id)
    } else {
      pendingPlaylistId.current = null
    }

    setState({ ...IDLE_STATE, status: 'downloading' })
    const dir = await window.downloadAPI.getMusicDir()
    api.start(url, dir)
  }, [api, instanceId])

  const startSpotify = useCallback(async (tracks: SpotifyTrack[], playlistName: string) => {
    if (isStartingOrRunning.current) return
    isStartingOrRunning.current = true
    activeOwnerId = instanceId
    pendingImports.current = []

    const trimmedName = playlistName.trim()
    if (trimmedName) {
      const id = crypto.randomUUID()
      pendingPlaylistId.current = id
      useAppStore.getState().createPlaylist(trimmedName, [], undefined, id)
    } else {
      pendingPlaylistId.current = null
    }

    setState({ ...IDLE_STATE, status: 'downloading' })
    const dir = await window.downloadAPI.getMusicDir()
    api.startSpotify(tracks, dir)
  }, [api, instanceId])

  const cancel = useCallback(() => {
    isStartingOrRunning.current = false
    api.cancel()
    activeOwnerId = null
    pendingImports.current = []

    const playlistId = pendingPlaylistId.current
    pendingPlaylistId.current = null

    if (playlistId) {
      const trackIds = useAppStore.getState().playlists.find((p) => p.id === playlistId)?.trackIds ?? []
      if (trackIds.length === 0) useAppStore.getState().deletePlaylist(playlistId)
    }

    setState(IDLE_STATE)
  }, [api])

  const startBatchUrls = useCallback(async (urls: string[]) => {
    if (isStartingOrRunning.current) return
    isStartingOrRunning.current = true
    activeOwnerId = instanceId
    pendingImports.current = []
    pendingPlaylistId.current = null
    setState({ ...IDLE_STATE, status: 'downloading' })
    const dir = await window.downloadAPI.getMusicDir()
    api.startBatchUrls(urls, dir)
  }, [api, instanceId])

  const reset = useCallback(() => {
    isStartingOrRunning.current = false
    activeOwnerId = null
    pendingImports.current = []
    pendingPlaylistId.current = null
    setState(IDLE_STATE)
  }, [])

  return { state, start, startSpotify, startBatchUrls, cancel, reset }
}
