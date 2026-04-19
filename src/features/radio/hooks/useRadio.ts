import { useCallback, useEffect, useRef, useState } from 'react'
import { useAppStore } from '../../../app/store/useAppStore'
import { localPathToFileUri } from '../../../shared/utils/local-file-uri'
import type { Track } from '../../../shared/types/music'
import { playerOrchestrator } from '../../../core/player/player-orchestrator'

const BUFFER_SIZE = 2

export function useRadio() {
  const [isDownloading, setIsDownloading] = useState(false)
  const [isResolving, setIsResolving] = useState(false)

  const pendingIdsRef = useRef<string[]>([])
  const isDownloadingRef = useRef(false)
  const sessionYtIdsRef = useRef<string[]>([])
  const outputDirRef = useRef<string>('')

  const triggerNextDownload = useCallback(async () => {
    if (isDownloadingRef.current) return
    if (!useAppStore.getState().radioActive) return

    if (pendingIdsRef.current.length === 0) {
      const lastId = sessionYtIdsRef.current[sessionYtIdsRef.current.length - 1]
      if (!lastId) return
      const ids = await window.radioAPI.getMixIds(lastId)
      const known = new Set(sessionYtIdsRef.current)
      pendingIdsRef.current = ids.filter((id) => !known.has(id))
      if (pendingIdsRef.current.length === 0) return
    }

    const videoId = pendingIdsRef.current.shift()
    if (!videoId) return

    isDownloadingRef.current = true
    setIsDownloading(true)
    window.radioAPI.downloadTrack(videoId, outputDirRef.current)
  }, [])

  const checkBuffer = useCallback(() => {
    const s = useAppStore.getState()
    if (!s.radioActive) return
    const ahead = s.queue.length - 1 - s.currentQueueIndex
    if (ahead < BUFFER_SIZE) {
      void triggerNextDownload()
    }
  }, [triggerNextDownload])

  // IPC listeners — mounted once and stable for the app lifetime
  useEffect(() => {
    window.radioAPI.onTrackReady(async ({ filePath, youtubeId }) => {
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
          youtubeId: meta.youtubeId ?? youtubeId,
        }
        const s = useAppStore.getState()
        s.appendLibraryTracks([track])
        s.appendToQueue(track)
        s.appendRadioSessionTrack(track.id)
        sessionYtIdsRef.current.push(youtubeId)
      } catch (err) {
        console.warn('[radio] importFromPath failed:', err)
      }
    })

    window.radioAPI.onDownloadDone(() => {
      isDownloadingRef.current = false
      setIsDownloading(false)
      checkBuffer()
    })

    return () => window.radioAPI.removeAllListeners()
  }, [checkBuffer])

  // Watch queue advancement to refill buffer
  const currentQueueIndex = useAppStore((s) => s.currentQueueIndex)
  useEffect(() => {
    checkBuffer()
  }, [currentQueueIndex, checkBuffer])

  const startRadio = useCallback(async (track: Track) => {
    setIsResolving(true)
    try {
      const outputDir = await window.libraryAPI.getMusicDir()
      outputDirRef.current = outputDir

      let seedId = track.youtubeId
      if (!seedId) {
        seedId = await window.radioAPI.resolveSeed(track.title, track.artist) ?? undefined
      }
      if (!seedId) {
        console.warn('[radio] could not resolve seed YouTube ID for:', track.title)
        return
      }

      const mixIds = await window.radioAPI.getMixIds(seedId)
      if (mixIds.length === 0) {
        console.warn('[radio] no mix IDs returned for seed:', seedId)
        return
      }

      const knownYtIds = new Set(
        useAppStore.getState().libraryTracks
          .map((t) => t.youtubeId)
          .filter(Boolean) as string[]
      )
      pendingIdsRef.current = mixIds.filter((id) => !knownYtIds.has(id))
      sessionYtIdsRef.current = []
      isDownloadingRef.current = false

      const s = useAppStore.getState()
      s.clearRadioSession()
      s.setRadioSeedTrackId(track.id)
      s.setRadioActive(true)

      await playerOrchestrator.playFromQueue(track, [track])

      void triggerNextDownload()
    } finally {
      setIsResolving(false)
    }
  }, [triggerNextDownload])

  const stopRadio = useCallback(() => {
    window.radioAPI.cancel()
    isDownloadingRef.current = false
    setIsDownloading(false)
    pendingIdsRef.current = []
    sessionYtIdsRef.current = []
    useAppStore.getState().clearRadioSession()
  }, [])

  const refreshRadio = useCallback(() => {
    window.radioAPI.cancel()
    isDownloadingRef.current = false
    setIsDownloading(false)
    pendingIdsRef.current = []
    sessionYtIdsRef.current = []
    useAppStore.getState().clearRadioSession()
  }, [])

  const radioActive = useAppStore((s) => s.radioActive)
  const radioSeedTrackId = useAppStore((s) => s.radioSeedTrackId)
  const radioSessionTrackIds = useAppStore((s) => s.radioSessionTrackIds)

  return {
    radioActive,
    radioSeedTrackId,
    radioSessionTrackIds,
    isDownloading,
    isResolving,
    startRadio,
    stopRadio,
    refreshRadio,
  }
}
