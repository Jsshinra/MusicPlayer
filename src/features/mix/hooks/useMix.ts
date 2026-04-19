import { useEffect, useCallback } from 'react'
import { useAppStore } from '../../../app/store/useAppStore'
import { localPathToFileUri } from '../../../shared/utils/local-file-uri'
import type { Track } from '../../../shared/types/music'

export type MixStatus = 'idle' | 'extracting' | 'downloading'

export interface MixState {
  status: MixStatus
  done: number
  total: number
}

// Module-level state shared across renders — avoids stale closure issues
// without needing a context or store slice for something this ephemeral.
let _setState: ((s: MixState) => void) | null = null

export function useMix(
  _state: MixState,
  setState: (s: MixState) => void,
) {
  _setState = setState

  useEffect(() => {
    window.mixAPI.onProgress(({ done, total, stage }) => {
      _setState?.({ status: stage as MixStatus, done, total })
    })

    window.mixAPI.onTrackReady(async ({ filePath }) => {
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
        useAppStore.getState().appendToQueue(track)
      } catch { /* import failed, skip */ }
    })

    window.mixAPI.onDone(() => {
      _setState?.({ status: 'idle', done: 0, total: 0 })
    })

    window.mixAPI.onError(() => {
      _setState?.({ status: 'idle', done: 0, total: 0 })
    })

    return () => window.mixAPI.removeAllListeners()
  }, [])

  const start = useCallback(async (videoId: string) => {
    const musicDir = await window.downloadAPI.getMusicDir()
    const knownIds = useAppStore.getState().libraryTracks
      .map((t) => t.youtubeId)
      .filter((id): id is string => !!id)
    setState({ status: 'extracting', done: 0, total: 0 })
    window.mixAPI.start(videoId, musicDir, knownIds)
  }, [setState])

  const cancel = useCallback(() => {
    window.mixAPI.cancel()
    setState({ status: 'idle', done: 0, total: 0 })
  }, [setState])

  return { start, cancel }
}
