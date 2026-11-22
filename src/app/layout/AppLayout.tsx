import { useEffect, useCallback, useRef, useState } from "react";
import { localPathToFileUri } from "../../shared/utils/local-file-uri";
import type { Track } from "../../shared/types/music";
import { useTranslation } from "../../shared/i18n/useTranslation";
import { LocalLibrarySection } from "../../features/library/components/LocalLibrarySection";
import { RecentTracksSection } from "../../features/library/components/RecentTracksSection";
import { FavoritesSection } from "../../features/library/components/FavoritesSection";
import { QueueSection } from "../../features/library/components/QueueSection";
import { YoutubeDownloader } from "../../features/downloader/components/YoutubeDownloader";
import { YoutubeBuscador } from "../../features/downloader/components/YoutubeBuscador";
import { SpotifyDownloader } from "../../features/downloader/components/SpotifyDownloader";
import { PlaylistDetailView } from "../../features/playlists/components/PlaylistDetailView";
import { CreatePlaylistModal } from "../../features/playlists/components/CreatePlaylistModal";
import { SettingsView } from "../../features/settings/components/SettingsView";
import { PlayerBar } from "../../features/player/components/PlayerBar";
import { NowPlayingPanel } from "../../features/player/components/NowPlayingPanel";
import { RadioSection } from "../../features/radio/components/RadioSection";
import { RadioDownloadsSection } from "../../features/radio/components/RadioDownloadsSection";
import { useRadio } from "../../features/radio/hooks/useRadio";
import { AmbientGlow } from "../../shared/components/AmbientGlow";
import { VoiceSearchOverlay } from "../../shared/components/VoiceSearchOverlay";
import { Sidebar } from "./Sidebar";
import { SmartPlaylistView } from "../../features/smart-playlists/components/SmartPlaylistView";
import type { SmartPlaylistId } from "../../features/smart-playlists/smart-playlists";
import { DuplicatesView } from "../../features/library/components/DuplicatesView";
import { buildSyncResponse, mergeSync, sanitizeSyncRequest } from "../../features/sync/merge-sync";
import { useAppStore } from "../store/useAppStore";
import { useVoiceSearch } from "../../features/voice/hooks/useVoiceSearch";
import { playerOrchestrator } from "../../core/player/player-orchestrator";

export type ActiveView = "library" | "favorites" | "recents" | "queue" | "search" | "download" | "spotify-download" | "playlist-detail" | "smart-playlist" | "duplicates" | "settings" | "radio" | "radio-downloads";

export default function AppLayout() {
  const t = useTranslation();
  const [activeView, setActiveView] = useState<ActiveView>("library");
  const mainRef = useRef<HTMLElement>(null);
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [activeSmartId, setActiveSmartId] = useState<SmartPlaylistId | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isNowPlayingOpen, setIsNowPlayingOpen] = useState(false);
  const [isMiniPlayerOpen, setIsMiniPlayerOpen] = useState(false);

  // ── Mini player window sync ───────────────────────────────────────────────
  const [toast, setToast] = useState<{ message: string; key: number } | null>(null);
  const [updateState, setUpdateState] = useState<'idle' | 'downloading' | 'ready'>('idle');
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (message: string) => {
    console.log('[toast] showToast called:', message)
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ message, key: Date.now() });
    toastTimerRef.current = setTimeout(() => setToast(null), 3000);
  };

  const voiceSearchEnabled  = useAppStore((s) => s.voiceSearchEnabled);
  const voiceSearchKey      = useAppStore((s) => s.voiceSearchKey);
  const accentColor         = useAppStore((s) => s.accentColor)
  const bgColor             = useAppStore((s) => s.bgColor)
  const setVibeColor        = useAppStore((s) => s.setVibeColor)
  const dynamicVibeEnabled  = useAppStore((s) => s.dynamicVibeEnabled)
  const currentTrackArtwork = useAppStore((s) => s.currentTrack?.artworkUrl ?? null)
  const fontScale           = useAppStore((s) => s.fontScale)
  const discordRpcEnabled   = useAppStore((s) => s.discordRpcEnabled)
  const currentTrackForRpc  = useAppStore((s) => s.currentTrack)
  const playbackStateForRpc = useAppStore((s) => s.playbackState)
  const progressMsForRpc    = useAppStore((s) => s.progressMs)
  const playlists           = useAppStore((s) => s.playlists)
  const libraryTracks        = useAppStore((s) => s.libraryTracks);
  const removeLibraryTracks  = useAppStore((s) => s.removeLibraryTracks);
  const appendLibraryTracks  = useAppStore((s) => s.appendLibraryTracks);

  const { state: voiceState, start: startVoice, dismiss: dismissVoice } = useVoiceSearch()
  const { radioActive, radioSeedTrackId, radioSessionTrackIds, isDownloading: radioIsDownloading, isResolving: radioIsResolving, startRadio, playRadioTrack, stopRadio, refreshRadio, reseedRadio, removeFromRadioQueue } = useRadio()

  const handleDeleteRadioTrack = useCallback(async (track: Track) => {
    await playerOrchestrator.removeTrackFromQueue(track.id)
    removeLibraryTracks([track.id], { purge: true })
    if (track.localPath) window.libraryAPI.deleteFile(track.localPath).catch(() => {})
  }, [removeLibraryTracks])

  // Scans are serialized: startup, the library view and a folder change can all
  // trigger one, and running them in parallel imported the same files twice.
  const scanQueueRef = useRef<Promise<void>>(Promise.resolve())
  const scanAndImportDir = (): Promise<void> => {
    const run = scanQueueRef.current.then(runScanAndImport, runScanAndImport)
    scanQueueRef.current = run.catch(() => {})
    return run
  }

  const runScanAndImport = async () => {
    const allPaths = await window.libraryAPI.scanMusicDir()
    const knownPaths = new Set(
      useAppStore.getState().libraryTracks.map((t) => t.localPath).filter(Boolean)
    )
    const newPaths = allPaths.filter((p) => !knownPaths.has(p))
    if (newPaths.length === 0) return
    const results = await Promise.allSettled(
      newPaths.map((p) => window.libraryAPI.importFromPath(p))
    )
    const newTracks: Track[] = results
      .filter((r): r is PromiseFulfilledResult<TrackMeta> => r.status === 'fulfilled')
      .map((r) => ({
        id: `local-${r.value.path}`,
        source: 'local' as const,
        title: r.value.title,
        artist: r.value.artist,
        album: r.value.album,
        durationMs: r.value.durationMs,
        uri: localPathToFileUri(r.value.path),
        localPath: r.value.path,
        artworkUrl: r.value.artworkPath ? localPathToFileUri(r.value.artworkPath) : undefined,
        youtubeId: r.value.youtubeId,
      }))
    if (newTracks.length > 0) appendLibraryTracks(newTracks)
  }

  const handleMusicDirChange = async (oldDir: string, newDir: string) => {
    if (oldDir === newDir) return
    const norm = (p: string) => p.replace(/\\/g, '/').toLowerCase()
    const fileName = (p: string) => norm(p).split('/').pop() ?? ''
    const inDir = (p: string | undefined, dir: string) => Boolean(p && norm(p).startsWith(norm(dir) + '/'))

    // Track IDs are path-based, so changing folders changes every ID. Remember
    // the old ID per file name so favorites / playlists / play counts follow the
    // songs into the new folder instead of pointing at nothing.
    const oldTracks = useAppStore.getState().libraryTracks.filter((t) => inDir(t.localPath, oldDir))
    const oldIdByName = new Map(oldTracks.map((t) => [fileName(t.localPath!), t.id]))
    if (oldTracks.length > 0) removeLibraryTracks(oldTracks.map((t) => t.id))

    await scanAndImportDir()

    const idMap: Record<string, string> = {}
    for (const t of useAppStore.getState().libraryTracks) {
      if (!inDir(t.localPath, newDir)) continue
      const oldId = oldIdByName.get(fileName(t.localPath!))
      if (oldId && oldId !== t.id) idMap[oldId] = t.id
    }
    if (Object.keys(idMap).length > 0) useAppStore.getState().remapTrackIds(idMap)
  };

  const handlePlaylistSelect = (id: string) => {
    setActivePlaylistId(id);
    setActiveView("playlist-detail");
  };

  const handleSmartSelect = (id: SmartPlaylistId) => {
    setActiveSmartId(id);
    setActiveView("smart-playlist");
  };

  const handleBackFromPlaylist = () => {
    setActivePlaylistId(null);
    setActiveView("library");
  };

  const handleVoiceTrigger = useCallback(() => {
    if (!voiceSearchEnabled) return
    if (voiceState.status !== 'idle') return
    void startVoice()
  }, [voiceSearchEnabled, voiceState.status, startVoice])

  useEffect(() => {
    if (activeView === "settings") mainRef.current?.scrollTo({ top: 0 });
  }, [activeView]);

  // Auto-updater listeners
  useEffect(() => {
    window.updaterAPI.onUpdateAvailable(() => setUpdateState('downloading'))
    window.updaterAPI.onUpdateDownloaded(() => setUpdateState('ready'))
    window.updaterAPI.onError((msg) => {
      setUpdateState('idle')
      showToast(`Error al actualizar: ${msg}`)
    })
    return () => window.updaterAPI.removeAllListeners()
  }, [])

  // On startup: backfill youtubeId for tracks that don't have it yet
  useEffect(() => {
    const missing = libraryTracks.filter((t) => !t.youtubeId && t.localPath)
    if (missing.length === 0) return
    missing.forEach(async (t) => {
      const id = await window.libraryAPI.readYoutubeId(t.localPath!)
      if (!id) return
      useAppStore.setState((s) => ({
        libraryTracks: s.libraryTracks.map((lt) =>
          lt.id === t.id ? { ...lt, youtubeId: id } : lt
        ),
        queue: s.queue.map((qt) =>
          qt.id === t.id ? { ...qt, youtubeId: id } : qt
        ),
        currentTrack: s.currentTrack?.id === t.id
          ? { ...s.currentTrack, youtubeId: id }
          : s.currentTrack,
      }))
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // On startup: remove any tracks whose file no longer exists on disk.
  useEffect(() => {
    const paths = libraryTracks
      .filter((t) => t.localPath)
      .map((t) => t.localPath as string)
    if (paths.length > 0) {
      window.libraryAPI.checkPaths(paths).then((missingPaths) => {
        if (missingPaths.length === 0) return
        const missingSet = new Set(missingPaths)
        const idsToRemove = libraryTracks
          .filter((t) => t.localPath && missingSet.has(t.localPath))
          .map((t) => t.id)
        if (idsToRemove.length > 0) removeLibraryTracks(idsToRemove)
      })
    }

    // On startup: tracks imported before "date added" existed get it from the file's date
    const { trackAddedAt } = useAppStore.getState()
    const undated = libraryTracks.filter((t) => t.localPath && trackAddedAt[t.id] === undefined)
    if (undated.length > 0) {
      window.libraryAPI.getFileTimes(undated.map((t) => t.localPath!)).then((times) => {
        const byId: Record<string, number> = {}
        for (const t of undated) {
          const ts = times[t.localPath!]
          if (ts) byId[t.id] = ts
        }
        useAppStore.getState().backfillTrackAddedAt(byId)
      }).catch(() => {})
    }

    // On startup: import any files in MusicApp that aren't in the library yet.
    void scanAndImportDir()

    // Live watch: remove tracks as soon as their file is deleted during this session.
    window.libraryAPI.onFileDeleted(({ filePath }) => {
      const idsToRemove = useAppStore.getState().libraryTracks
        .filter((t) => t.localPath === filePath)
        .map((t) => t.id)
      if (idsToRemove.length > 0) removeLibraryTracks(idsToRemove)
    })

    return () => window.libraryAPI.removeFileDeletedListener()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []) // intentionally empty — run once on mount after rehydration

  // WiFi sync: merge the phone's favorites / playlists / plays into the store
  useEffect(() => window.syncAPI.onMergeRequest((payload) => {
    const request = sanitizeSyncRequest(payload)
    if (!request) throw new Error('Invalid sync payload')
    const s = useAppStore.getState()
    const next = mergeSync({
      favoriteTrackIds: s.favoriteTrackIds,
      favoriteUpdatedAt: s.favoriteUpdatedAt,
      playlists: s.playlists,
      deletedPlaylists: s.deletedPlaylists,
      playCounts: s.playCounts,
      lastPlayedAt: s.lastPlayedAt,
    }, request)
    s.applySyncState(next)
    return buildSyncResponse(next)
  }), [])

  // Media key global shortcuts forwarded from main process
  useEffect(() => {
    window.mediaAPI.onPlayPause(() => {
      const s = useAppStore.getState()
      if (s.playbackState === 'playing') void playerOrchestrator.pause()
      else void playerOrchestrator.resume()
    })
    window.mediaAPI.onNext(()     => void playerOrchestrator.next())
    window.mediaAPI.onPrevious(() => void playerOrchestrator.previous())
    window.mediaAPI.onPause(()    => void playerOrchestrator.pause())
    return () => window.mediaAPI.removeAllListeners()
  }, [])

  // navigator.mediaSession — integrates with Windows SMTC so media keys
  // work even when a fullscreen app (e.g. a game) has exclusive input.
  useEffect(() => {
    if (!navigator.mediaSession) return
    const ms = navigator.mediaSession
    ms.setActionHandler('play', () => void playerOrchestrator.resume())
    ms.setActionHandler('pause', () => void playerOrchestrator.pause())
    ms.setActionHandler('previoustrack', () => void playerOrchestrator.previous())
    ms.setActionHandler('nexttrack', () => void playerOrchestrator.next())
    ms.setActionHandler('stop', () => void playerOrchestrator.pause())
    return () => {
      ms.setActionHandler('play', null)
      ms.setActionHandler('pause', null)
      ms.setActionHandler('previoustrack', null)
      ms.setActionHandler('nexttrack', null)
      ms.setActionHandler('stop', null)
    }
  }, [])

  // Keep mediaSession metadata in sync with the current track
  useEffect(() => {
    if (!navigator.mediaSession) return
    if (!currentTrackForRpc) {
      navigator.mediaSession.metadata = null
      return
    }
    const artwork: MediaImage[] = currentTrackForRpc.artworkUrl
      ? [{ src: currentTrackForRpc.artworkUrl }]
      : []
    navigator.mediaSession.metadata = new MediaMetadata({
      title: currentTrackForRpc.title,
      artist: currentTrackForRpc.artist ?? '',
      album: currentTrackForRpc.album ?? '',
      artwork,
    })
  }, [currentTrackForRpc])

  useEffect(() => {
    if (!navigator.mediaSession) return
    navigator.mediaSession.playbackState =
      playbackStateForRpc === 'playing' ? 'playing' :
      playbackStateForRpc === 'paused'  ? 'paused'  : 'none'
  }, [playbackStateForRpc])

  useEffect(() => {
    document.documentElement.style.setProperty('--accent', accentColor)
  }, [accentColor])

  useEffect(() => {
    if (!dynamicVibeEnabled || !currentTrackArtwork?.startsWith('file://')) { setVibeColor(null); return }
    window.libraryAPI.getDominantColor(currentTrackArtwork)
      .then((color) => setVibeColor(color))
      .catch(() => setVibeColor(null))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrackArtwork, dynamicVibeEnabled])

  useEffect(() => {
    document.documentElement.style.setProperty('--bg', bgColor)
  }, [bgColor])

  useEffect(() => {
    const size = fontScale === 'small' ? '16px' : fontScale === 'large' ? '20px' : '18px'
    document.documentElement.style.fontSize = size
  }, [fontScale])


  // Discord Rich Presence — sync enabled/disabled state to main process
  useEffect(() => {
    window.discordAPI.setEnabled(discordRpcEnabled)
  }, [discordRpcEnabled])

  // Progress last sent to Discord and when, to detect seeks
  const discordSentRef = useRef<{ progressMs: number; at: number }>({ progressMs: 0, at: 0 })

  const sendDiscordUpdate = (progressMs: number) => {
    discordSentRef.current = { progressMs, at: Date.now() }
    window.discordAPI.update(
      currentTrackForRpc
        ? {
            title: currentTrackForRpc.title,
            artist: currentTrackForRpc.artist,
            album: currentTrackForRpc.album,
            progressMs,
            durationMs: currentTrackForRpc.durationMs,
            youtubeId: currentTrackForRpc.youtubeId,
          }
        : null,
      playbackStateForRpc === 'playing'
    )
  }

  // Discord Rich Presence — send update when track or playback state changes
  useEffect(() => {
    if (!discordRpcEnabled) return
    sendDiscordUpdate(progressMsForRpc)
  // progressMs is intentionally excluded — we only re-send on track/state change
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrackForRpc?.id, playbackStateForRpc, discordRpcEnabled])

  // Discord Rich Presence — re-send after a seek. Discord extrapolates the time
  // from the timestamps it got, so only a jump away from that estimate needs an update.
  useEffect(() => {
    if (!discordRpcEnabled || !currentTrackForRpc) return
    const sent = discordSentRef.current
    const expected = playbackStateForRpc === 'playing'
      ? sent.progressMs + (Date.now() - sent.at)
      : sent.progressMs
    if (Math.abs(progressMsForRpc - expected) > 2500) sendDiscordUpdate(progressMsForRpc)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progressMsForRpc])

  // Discord Rich Presence — update view label when browsing
  useEffect(() => {
    if (!discordRpcEnabled) return
    const playlistName = activePlaylistId
      ? playlists.find(p => p.id === activePlaylistId)?.name
      : undefined
    window.discordAPI.setView(activeView, playlistName)
  }, [activeView, activePlaylistId, discordRpcEnabled, playlists])

  // Discord Rich Presence — re-send fresh state when Discord reconnects
  useEffect(() => {
    window.discordAPI.onReconnected(() => {
      if (!discordRpcEnabled) return
      const s = useAppStore.getState()
      window.discordAPI.update(
        s.currentTrack
          ? {
              title: s.currentTrack.title,
              artist: s.currentTrack.artist,
              album: s.currentTrack.album,
              progressMs: s.progressMs,
              durationMs: s.currentTrack.durationMs,
              youtubeId: s.currentTrack.youtubeId,
            }
          : null,
        s.playbackState === 'playing'
      )
    })
    return () => window.discordAPI.removeReconnectedListener()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [discordRpcEnabled])

  // Re-scan music dir when returning to library (catches album downloads done while away)
  useEffect(() => {
    if (activeView === 'library') void scanAndImportDir()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeView])

  // Register/unregister global shortcut when key or enabled state changes
  useEffect(() => {
    if (voiceSearchEnabled) {
      window.voiceAPI.registerShortcut(voiceSearchKey)
    } else {
      window.voiceAPI.unregisterShortcut()
    }
  }, [voiceSearchEnabled, voiceSearchKey])

  // Listen for trigger from global shortcut
  useEffect(() => {
    window.voiceAPI.onTrigger(handleVoiceTrigger)
    return () => window.voiceAPI.removeTriggerListener()
  }, [handleVoiceTrigger])

  // Mini player — open/close window
  useEffect(() => {
    if (isMiniPlayerOpen) window.miniPlayerAPI.open()
    else window.miniPlayerAPI.close()
  }, [isMiniPlayerOpen])

  // Mini player — sync playback state to mini window
  useEffect(() => {
    if (!isMiniPlayerOpen) return
    const s = useAppStore.getState()
    window.miniPlayerAPI.sendState({
      title: s.currentTrack?.title ?? 'Nothing playing',
      artist: s.currentTrack?.artist ?? '',
      artworkUrl: s.currentTrack?.artworkUrl ?? null,
      isPlaying: s.playbackState === 'playing',
      progressMs: s.progressMs,
      durationMs: s.durationMs,
      canGoPrev: s.currentTrack !== null,
      canGoNext: s.currentTrack !== null,
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMiniPlayerOpen, currentTrackForRpc?.id, playbackStateForRpc, progressMsForRpc])

  // Mini player — handle commands from mini window + window closed externally
  useEffect(() => {
    window.miniPlayerAPI.onCommand((cmd) => {
      const c = cmd as MiniPlayerCommand
      if (c.type === 'play-pause') {
        if (useAppStore.getState().playbackState === 'playing') void playerOrchestrator.pause()
        else void playerOrchestrator.resume()
      } else if (c.type === 'next') {
        void playerOrchestrator.next()
      } else if (c.type === 'prev') {
        void playerOrchestrator.previous()
      } else if (c.type === 'seek') {
        void playerOrchestrator.seek(c.value)
      } else if (c.type === 'close' || c.type === 'show-main') {
        setIsMiniPlayerOpen(false)
      }
    })
    window.miniPlayerAPI.onClosed(() => setIsMiniPlayerOpen(false))
    return () => window.miniPlayerAPI.removeAllListeners()
  }, [])

  return (
    <div className="relative flex h-screen overflow-hidden text-white gap-3 p-3" style={{ backgroundColor: bgColor }}>
      <AmbientGlow />
      <Sidebar
        activeView={activeView}
        onViewChange={setActiveView}
        activeSmartId={activeSmartId}
        onSmartSelect={handleSmartSelect}
        activePlaylistId={activePlaylistId}
        onPlaylistSelect={handlePlaylistSelect}
        onCreatePlaylist={() => setIsCreateModalOpen(true)}
      />
      <div className="relative z-10 flex flex-1 flex-col bg-black/10 rounded-xl overflow-hidden">
        <NowPlayingPanel open={isNowPlayingOpen} onClose={() => setIsNowPlayingOpen(false)} />
        <main ref={mainRef} className="flex-1 overflow-y-auto px-6 py-6 md:px-8 md:py-8">
          {activeView === "radio" && (
            <RadioSection
              radioActive={radioActive}
              radioSeedTrackId={radioSeedTrackId}
              radioSessionTrackIds={radioSessionTrackIds}
              isDownloading={radioIsDownloading}
              isResolving={radioIsResolving}
              onStartRadio={startRadio}
              onPlayRadioTrack={playRadioTrack}
              onStop={stopRadio}
              onRefresh={refreshRadio}
              onReseed={reseedRadio}
              onOpenDownloads={() => setActiveView("radio-downloads")}
              onRemoveFromQueue={(id) => void removeFromRadioQueue(id)}
              onDeleteTrack={(track) => void handleDeleteRadioTrack(track)}
            />
          )}
          {activeView === "radio-downloads" && (
            <RadioDownloadsSection onBack={() => setActiveView("radio")} />
          )}
          {activeView === "library" && <LocalLibrarySection onToast={showToast} />}
          {activeView === "favorites" && <FavoritesSection onToast={showToast} />}
          {activeView === "recents" && <RecentTracksSection />}
          {activeView === "queue" && <QueueSection />}
          {activeView === "settings" && <SettingsView onMusicDirChange={handleMusicDirChange} />}
          {activeView === "smart-playlist" && activeSmartId && (
            <SmartPlaylistView id={activeSmartId} onToast={showToast} />
          )}
          {activeView === "duplicates" && <DuplicatesView onToast={showToast} />}
          {activeView === "playlist-detail" && activePlaylistId && (
            <PlaylistDetailView
              playlistId={activePlaylistId}
              onBack={handleBackFromPlaylist}
            />
          )}
          {/* Always mounted so the download:done listener survives view changes */}
          <div style={{ display: activeView === "search" ? undefined : "none" }}>
            <YoutubeBuscador />
          </div>
          <div style={{ display: activeView === "download" ? undefined : "none" }}>
            <YoutubeDownloader />
          </div>
          <div style={{ display: activeView === "spotify-download" ? undefined : "none" }}>
            <SpotifyDownloader />
          </div>
        </main>
        {toast && (
          <div
            className="absolute bottom-20 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-full border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-medium text-white shadow-lg whitespace-nowrap pointer-events-none"
          >
            <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" className="text-green-400 shrink-0">
              <path d="M13.854 3.646a.5.5 0 0 1 0 .708l-7 7a.5.5 0 0 1-.708 0l-3.5-3.5a.5.5 0 1 1 .708-.708L6.5 10.293l6.646-6.647a.5.5 0 0 1 .708 0z"/>
            </svg>
            {toast.message}
          </div>
        )}
        {updateState === 'downloading' && (
          <div className="flex items-center justify-between gap-3 border-t border-zinc-800 bg-zinc-900 px-4 py-2 text-xs text-zinc-400">
            <div className="flex items-center gap-2">
              <svg className="animate-spin shrink-0" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
              </svg>
              {t.downloadingUpdate}
            </div>
          </div>
        )}
        {updateState === 'ready' && (
          <div className="flex items-center justify-between gap-3 border-t border-zinc-700 bg-zinc-900 px-4 py-2 text-xs">
            <span className="text-zinc-300">{t.newVersionReady}</span>
            <button
              onClick={() => window.updaterAPI.install()}
              className="rounded-full bg-white px-3 py-1 text-xs font-medium text-black hover:bg-zinc-200 transition-colors"
            >
              {t.installAndRestart}
            </button>
          </div>
        )}
        <PlayerBar
          onExpandNowPlaying={() => setIsNowPlayingOpen(true)}
          onToggleMiniPlayer={() => setIsMiniPlayerOpen((v) => !v)}
          miniPlayerActive={isMiniPlayerOpen}
        />
      </div>

      {isCreateModalOpen && (
        <CreatePlaylistModal onClose={() => setIsCreateModalOpen(false)} />
      )}

      <VoiceSearchOverlay state={voiceState} onDismiss={dismissVoice} />
    </div>
  );
}
