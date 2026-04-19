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
  // ytIds of tracks already downloaded this session (to skip on re-seed)
  const downloadedYtIdsRef = useRef<string[]>([])
  // ytId to use as base for the next mix fetch
  const reseedIdRef = useRef<string | null>(null)
  const outputDirRef = useRef<string>('')

  const triggerNextDownload = useCallback(async () => {
    if (isDownloadingRef.current) return
    if (!useAppStore.getState().radioActive) return

    if (pendingIdsRef.current.length === 0) {
      const seedId = reseedIdRef.current
      if (!seedId) return
      const ids = await window.radioAPI.getMixIds(seedId)
      const known = new Set([
        ...downloadedYtIdsRef.current,
        ...useAppStore.getState().libraryTracks.map((t) => t.youtubeId).filter(Boolean) as string[],
      ])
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

  // IPC listeners — mounted once for the app lifetime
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
        downloadedYtIdsRef.current.push(youtubeId)
        // Last downloaded track becomes the next re-seed base
        reseedIdRef.current = youtubeId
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

  // On mount: if radio was active when app closed, restore refs so future
  // downloads work — but do NOT start downloading yet.
  useEffect(() => {
    const s = useAppStore.getState()
    if (!s.radioActive) return

    void window.libraryAPI.getMusicDir().then((dir) => {
      outputDirRef.current = dir

      // Rebuild downloaded ytIds from persisted session tracks
      const ytIds = s.radioSessionTrackIds
        .map((id) => s.libraryTracks.find((t) => t.id === id)?.youtubeId)
        .filter(Boolean) as string[]
      downloadedYtIdsRef.current = ytIds

      // Re-seed base: last downloaded track, or the seed track itself
      const lastYtId = ytIds[ytIds.length - 1]
      const seedTrack = s.radioSeedTrackId
        ? s.libraryTracks.find((t) => t.id === s.radioSeedTrackId)
        : null
      reseedIdRef.current = lastYtId ?? seedTrack?.youtubeId ?? null
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []) // run once on mount, no downloads triggered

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
      downloadedYtIdsRef.current = []
      isDownloadingRef.current = false
      reseedIdRef.current = seedId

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

  // Called when user clicks play on a track in the active radio view.
  // That track becomes the new re-seed base; downloads only start when
  // the queue buffer needs filling (checkBuffer via currentQueueIndex effect).
  const playRadioTrack = useCallback((track: Track, allRadioTracks: Track[]) => {
    // Update re-seed base to the played track
    if (track.youtubeId) {
      reseedIdRef.current = track.youtubeId
      pendingIdsRef.current = [] // force fresh mix fetch on next download
    }
    void playerOrchestrator.playFromQueue(track, allRadioTracks)
  }, [])

  const stopRadio = useCallback(() => {
    window.radioAPI.cancel()
    isDownloadingRef.current = false
    setIsDownloading(false)
    pendingIdsRef.current = []
    downloadedYtIdsRef.current = []
    reseedIdRef.current = null
    useAppStore.getState().clearRadioSession()
  }, [])

  const refreshRadio = useCallback(() => {
    window.radioAPI.cancel()
    isDownloadingRef.current = false
    setIsDownloading(false)
    pendingIdsRef.current = []
    downloadedYtIdsRef.current = []
    reseedIdRef.current = null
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
    playRadioTrack,
    stopRadio,
    refreshRadio,
  }
}
