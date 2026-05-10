import { useCallback, useEffect, useRef, useState } from 'react'
import { useAppStore } from '../../../app/store/useAppStore'
import { localPathToFileUri } from '../../../shared/utils/local-file-uri'
import type { Track } from '../../../shared/types/music'
import { playerOrchestrator } from '../../../core/player/player-orchestrator'

const BUFFER_SIZE = 2
const ARTIST_VARIANCE_WINDOW = 2 // avoid uploader that matches any of the last N downloaded

/** Normalize a title/uploader for rough similarity dedup. */
function normalizeForMatch(s: string | undefined): string {
  if (!s) return ''
  return s
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/\b(official|oficial|video|audio|lyric|lyrics|visualizer|hd|hq|4k|mv|vevo|clip|remix|version|edit)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

interface MixCandidate { id: string; title: string; uploader: string }

export function useRadio() {
  const [isDownloading, setIsDownloading] = useState(false)
  const [isResolving, setIsResolving] = useState(false)

  const pendingRef = useRef<MixCandidate[]>([])
  const isDownloadingRef = useRef(false)
  // ytIds of tracks already downloaded this session (to skip on re-seed)
  const downloadedYtIdsRef = useRef<string[]>([])
  // uploaders of recently downloaded tracks (for artist variance)
  const recentUploadersRef = useRef<string[]>([])
  // ytId to use as base for the next mix fetch
  const reseedIdRef = useRef<string | null>(null)
  const outputDirRef = useRef<string>('')

  /**
   * Filter mix candidates:
   *  - drop ytIds already in library or already downloaded this session
   *  - drop entries whose normalized title matches an existing library track title (by same artist-ish)
   *  - prefer candidates whose uploader isn't in the recent-uploader window (variance)
   */
  const filterCandidates = useCallback((candidates: MixCandidate[]): MixCandidate[] => {
    const s = useAppStore.getState()
    const knownYtIds = new Set<string>([
      ...downloadedYtIdsRef.current,
      ...(s.libraryTracks.map((t) => t.youtubeId).filter(Boolean) as string[]),
    ])
    const libraryTitles = new Set(
      s.libraryTracks.map((t) => normalizeForMatch(t.title)).filter(Boolean)
    )

    const base = candidates.filter((c) => {
      if (knownYtIds.has(c.id)) return false
      const norm = normalizeForMatch(c.title)
      if (norm && libraryTitles.has(norm)) return false
      return true
    })

    const recentSet = new Set(
      recentUploadersRef.current.slice(-ARTIST_VARIANCE_WINDOW).map((u) => u.toLowerCase())
    )
    const varied = base.filter((c) => !recentSet.has((c.uploader || '').toLowerCase()))
    return varied.length > 0 ? varied : base
  }, [])

  const triggerNextDownload = useCallback(async () => {
    if (isDownloadingRef.current) return
    if (!useAppStore.getState().radioActive) return

    if (pendingRef.current.length === 0) {
      const seedId = reseedIdRef.current
      if (!seedId) return
      const candidates = await window.radioAPI.getMixIds(seedId)
      pendingRef.current = filterCandidates(candidates)
      if (pendingRef.current.length === 0) return
    }

    const next = pendingRef.current.shift()
    if (!next) return

    isDownloadingRef.current = true
    setIsDownloading(true)
    // remember the uploader we're about to download for variance tracking
    if (next.uploader) recentUploadersRef.current.push(next.uploader)
    window.radioAPI.downloadTrack(next.id, outputDirRef.current)
  }, [filterCandidates])

  const checkBuffer = useCallback(() => {
    const s = useAppStore.getState()
    if (!s.radioActive) return
    if (s.playbackOrigin !== 'radio') return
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
        s.appendRadioDownloadedTrack(track.id)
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

      // Rebuild recent uploaders (artist names) for variance
      recentUploadersRef.current = s.radioSessionTrackIds
        .map((id) => s.libraryTracks.find((t) => t.id === id)?.artist)
        .filter((a): a is string => Boolean(a))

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

      // Reset refs before starting
      downloadedYtIdsRef.current = []
      recentUploadersRef.current = []
      isDownloadingRef.current = false
      reseedIdRef.current = null
      pendingRef.current = []

      // Activate radio and start playing immediately — don't block on network calls
      const s = useAppStore.getState()
      s.clearRadioSession()
      s.setRadioSeedTrackId(track.id)
      s.setRadioActive(true)
      s.setPlaybackOrigin('radio')
      await playerOrchestrator.playFromQueue(track, [track])

      // Resolve seed and fetch mix candidates in the background
      let seedId = track.youtubeId
      if (!seedId) {
        seedId = await window.radioAPI.resolveSeed(track.title, track.artist) ?? undefined
      }
      if (!seedId) {
        console.warn('[radio] could not resolve seed YouTube ID for:', track.title)
        return
      }

      const candidates = await window.radioAPI.getMixIds(seedId)
      if (candidates.length === 0) {
        console.warn('[radio] no mix IDs returned for seed:', seedId)
        return
      }

      reseedIdRef.current = seedId
      pendingRef.current = filterCandidates(candidates)

      void triggerNextDownload()
    } finally {
      setIsResolving(false)
    }
  }, [triggerNextDownload, filterCandidates])

  // Called when user clicks play on a track in the active radio view.
  // That track becomes the new re-seed base; downloads only start when
  // the queue buffer needs filling (checkBuffer via currentQueueIndex effect).
  const playRadioTrack = useCallback((track: Track, allRadioTracks: Track[]) => {
    // Update re-seed base to the played track
    if (track.youtubeId) {
      reseedIdRef.current = track.youtubeId
      pendingRef.current = [] // force fresh mix fetch on next download
    }
    useAppStore.getState().setPlaybackOrigin('radio')
    void playerOrchestrator.playFromQueue(track, allRadioTracks)
  }, [])

  const stopRadio = useCallback(() => {
    window.radioAPI.cancel()
    isDownloadingRef.current = false
    setIsDownloading(false)
    pendingRef.current = []
    downloadedYtIdsRef.current = []
    recentUploadersRef.current = []
    reseedIdRef.current = null
    useAppStore.getState().clearRadioSession()
  }, [])

  const refreshRadio = useCallback(() => {
    window.radioAPI.cancel()
    isDownloadingRef.current = false
    setIsDownloading(false)
    pendingRef.current = []
    downloadedYtIdsRef.current = []
    recentUploadersRef.current = []
    reseedIdRef.current = null
    useAppStore.getState().clearRadioSession()
  }, [])

  /**
   * Change the seed track without clearing the session.
   * Cancels the in-progress download, fetches a new mix from the new seed,
   * and resumes downloading — already-downloaded tracks stay in the queue.
   */
  const reseedRadio = useCallback(async (track: Track) => {
    setIsResolving(true)
    try {
      window.radioAPI.cancel()
      isDownloadingRef.current = false
      setIsDownloading(false)
      pendingRef.current = []
      // Keep downloadedYtIdsRef intact so dedup still works across seeds

      useAppStore.getState().setRadioSeedTrackId(track.id)

      let seedId = track.youtubeId
      if (!seedId) {
        seedId = await window.radioAPI.resolveSeed(track.title, track.artist) ?? undefined
      }
      if (!seedId) {
        console.warn('[radio] could not resolve reseed YouTube ID for:', track.title)
        return
      }

      reseedIdRef.current = seedId
      const candidates = await window.radioAPI.getMixIds(seedId)
      pendingRef.current = filterCandidates(candidates)
      void triggerNextDownload()
    } finally {
      setIsResolving(false)
    }
  }, [triggerNextDownload, filterCandidates])

  /** Remove a single upcoming track from the radio queue without deleting file. */
  const removeFromRadioQueue = useCallback(async (trackId: string) => {
    await playerOrchestrator.removeTrackFromQueue(trackId)
    // keep library + radioDownloadedTrackIds (file stays on disk and in downloads view)
    const s = useAppStore.getState()
    // remove from current session view only
    const nextSession = s.radioSessionTrackIds.filter((id) => id !== trackId)
    useAppStore.setState({ radioSessionTrackIds: nextSession })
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
    reseedRadio,
    removeFromRadioQueue,
  }
}
