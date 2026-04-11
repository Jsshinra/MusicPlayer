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
}

export function useDownloader(outputDir: string) {
  const appendLibraryTracks = useAppStore((s) => s.appendLibraryTracks)
  const api = window.downloadAPI

  const [state, setState] = useState<DownloadState>({
    status: 'idle',
    percent: 0,
    speed: '',
    eta: '',
    errorMessage: '',
  })

  const isMounted = useRef(true)
  useEffect(() => {
    isMounted.current = true
    return () => { isMounted.current = false }
  }, [])

  // Register listeners once
  useEffect(() => {
    api.onProgress(({ percent, speed, eta }) => {
      if (!isMounted.current) return
      setState((s) => ({ ...s, status: 'downloading', percent, speed, eta }))
    })

    api.onDone(async ({ filePath }) => {
      // Always add to library regardless of mount state so the track persists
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
      } catch (err) {
        console.error('Failed to add downloaded file to library:', err)
      }

      // Only update UI state if still mounted
      if (isMounted.current) {
        setState((s) => ({ ...s, status: 'done', percent: 100 }))
      }
    })

    api.onError(({ message }) => {
      if (!isMounted.current) return
      setState((s) => ({ ...s, status: 'error', errorMessage: message }))
    })

    return () => {
      api.removeAllListeners('download:progress')
      api.removeAllListeners('download:done')
      api.removeAllListeners('download:error')
    }
  }, [api, appendLibraryTracks])

  const start = useCallback((url: string) => {
    setState({ status: 'downloading', percent: 0, speed: '', eta: '', errorMessage: '' })
    api.start(url, outputDir)
  }, [api, outputDir])

  const cancel = useCallback(() => {
    api.cancel()
    setState({ status: 'idle', percent: 0, speed: '', eta: '', errorMessage: '' })
  }, [api])

  const reset = useCallback(() => {
    setState({ status: 'idle', percent: 0, speed: '', eta: '', errorMessage: '' })
  }, [])

  return { state, start, cancel, reset }
}

