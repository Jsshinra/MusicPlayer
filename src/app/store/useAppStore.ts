import { create } from "zustand";
import { persist, type StorageValue } from "zustand/middleware";
import { SourceType, PlaybackState, Track, Playlist } from "../../shared/types/music";
import { localPathToFileUri } from "../../shared/utils/local-file-uri";
import type { Language } from "../../shared/i18n/translations";
 
const MAX_RECENT_TRACKS = 20;

/** Deletion records older than this are dropped — a phone offline that long re-adding a playlist is acceptable. */
const TOMBSTONE_TTL_MS = 180 * 24 * 60 * 60 * 1000;
function pruneTombstones(tombstones: Record<string, number>): Record<string, number> {
  const cutoff = Date.now() - TOMBSTONE_TTL_MS;
  return Object.fromEntries(Object.entries(tombstones).filter(([, at]) => at >= cutoff));
}

/** Caches fn's result per input reference, so unchanged arrays map to the same output object. */
function memoByRef<A, R>(fn: (input: A) => R): (input: A) => R {
  let lastInput: A | undefined;
  let lastOutput: R;
  let hasValue = false;
  return (input) => {
    if (!hasValue || input !== lastInput) {
      lastInput = input;
      lastOutput = fn(input);
      hasValue = true;
    }
    return lastOutput;
  };
}

/**
 * Persist storage that skips the write when no persisted field changed.
 * persist() saves on EVERY set(), and the player's 250ms sync loop sets
 * progress 4x/s — that serialized the whole store (~500KB, the queue copies
 * the library) and pushed it through sync IPC each time. Fields are compared
 * by reference; partialize memoizes the derived arrays so they stay stable.
 */
function createSkipUnchangedStorage<S extends Record<string, unknown>>() {
  let lastState: S | null = null;
  const isSame = (a: S, b: S) => {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k]);
  };
  return {
    getItem: (name: string): StorageValue<S> | null => {
      const raw = window.electronStore.getItem(name);
      return raw ? (JSON.parse(raw) as StorageValue<S>) : null;
    },
    setItem: (name: string, value: StorageValue<S>) => {
      if (lastState && isSame(lastState, value.state)) return;
      lastState = value.state;
      window.electronStore.setItem(name, JSON.stringify(value));
    },
    removeItem: (name: string) => {
      lastState = null;
      window.electronStore.removeItem(name);
    },
  };
}

// Keep artworkUrl only if it's a persistent file:// URI.
// Blob URLs and data: URLs are session-only and must be stripped.
const stripArtwork = ({ artworkUrl, ...track }: Track): Track => ({
  ...track,
  artworkUrl: artworkUrl?.startsWith('file://') ? artworkUrl : undefined,
  uri: track.localPath ? localPathToFileUri(track.localPath) : track.uri,
});
const persistLibrary = memoByRef((tracks: Track[]) =>
  tracks.filter((track) => Boolean(track.localPath)).map(stripArtwork));
const persistRecents = memoByRef((tracks: Track[]) =>
  tracks.filter((track) => Boolean(track.localPath)).map(stripArtwork));
const persistQueue = memoByRef((tracks: Track[]) => tracks.map(stripArtwork));
const persistCurrentTrack = memoByRef((track: Track | null) => (track ? stripArtwork(track) : null));

/** Minimal title cleanup applied when loading persisted tracks from the store. */
function cleanStoredTitle(title: string | undefined): string {
  if (!title) return ''
  return title
    .replace(/[\x00-\x1F\x7F]/g, '')
    .replace(/\s*[\(\[][^\)\]]*(?:official|oficial|lyric|video|audio|visualizer|hd|hq|4k|mv|vevo|clip|explicit|clean|remix|version|edit|música?)s?[^\)\]]*[\)\]]\s*/gi, '')
    .replace(/[\s–—-]+(?:official(?:\s+(?:music\s+)?(?:video|audio))?|oficial(?:\s+(?:music\s+)?(?:video|audio))?|lyric\s+video|visualizer|mv)\s*$/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim() || title.trim()
}
 
export type RepeatMode = "off" | "one" | "all";
export type PlaybackOrigin = 'library' | 'radio' | 'playlist' | 'queue' | null;

interface AppState {
  source: SourceType;
  playbackState: PlaybackState;
  currentTrack: Track | null;
  libraryTracks: Track[];
  queue: Track[];
  currentQueueIndex: number;
  shuffleOrder: number[];
  shuffleHistory: number[];
  progressMs: number;
  durationMs: number;
  volume: number;
  isVoiceListening: boolean;
  recentTracks: Track[];
  searchQuery: string;
  shuffleEnabled: boolean;
  repeatMode: RepeatMode;
  playlists: Playlist[];
  /** Track IDs the user has marked as favorite. */
  favoriteTrackIds: string[];
  /** Play count per track ID — how many times each track has started playing. */
  playCounts: Record<string, number>;
  /** When each track was added to the library (ms). Backfilled from file dates for older tracks. */
  trackAddedAt: Record<string, number>;
  /** When each track last started playing (ms). */
  lastPlayedAt: Record<string, number>;
  /** Duplicate groups the user marked as "not duplicates" (key = sorted track IDs). */
  dismissedDuplicateKeys: string[];
  /** When each favorite was last marked/unmarked (ms) — decides conflicts in the WiFi sync. */
  favoriteUpdatedAt: Record<string, number>;
  /** Deleted playlist IDs → when (ms), so the phone's copy doesn't bring them back on sync. */
  deletedPlaylists: Record<string, number>;
  voiceSearchEnabled: boolean;
  voiceSearchKey: string;
  voiceSearchLang: string;
  voiceMicDeviceId: string;
  accentColor: string;
  bgColor: string;
  vibeColor: string | null;
  dynamicVibeEnabled: boolean;
  vibeIntensity: number;
  personalizationOpen: boolean;
  uiDensity: 'compact' | 'normal';
  fontScale: 'small' | 'normal' | 'large';
  discordRpcEnabled: boolean;
  crossfadeDuration: number;
  showAlbumCovers: boolean;
  appLanguage: Language;
  // Playback origin — not persisted
  playbackOrigin: PlaybackOrigin;
  // Radio — not persisted
  radioActive: boolean;
  radioSeedTrackId: string | null;
  radioSessionTrackIds: string[];
  /** IDs of library tracks that were downloaded via radio (across all sessions, persisted). */
  radioDownloadedTrackIds: string[];

  setSource: (source: SourceType) => void;
  setPlaybackState: (state: PlaybackState) => void;
  setCurrentTrack: (track: Track | null) => void;
  setLibraryTracks: (tracks: Track[]) => void;
  appendLibraryTracks: (tracks: Track[]) => void;
  updateLibraryTrack: (id: string, updates: Partial<Track>) => void;
  /**
   * Removes tracks from the library, recents and queue. Favorites, play counts
   * and radio-download marks are only dropped with `purge: true` (the user
   * explicitly deleted the song) — automatic removals (file missing at startup,
   * watcher event, music folder change) keep them, like playlists do, so they
   * come back if the file reappears.
   */
  removeLibraryTracks: (ids: string[], options?: { purge?: boolean }) => void;
  /** Re-points favorites, play counts, playlists and radio marks from old track IDs to new ones. */
  remapTrackIds: (idMap: Record<string, string>, options?: { dedupePlaylists?: boolean }) => void;
  setQueue: (queue: Track[]) => void;
  appendToQueue: (track: Track) => void;
  setShuffleOrder: (order: number[]) => void;
  setShuffleHistory: (history: number[]) => void;
  setCurrentQueueIndex: (index: number) => void;
  setProgressMs: (progressMs: number) => void;
  setDurationMs: (durationMs: number) => void;
  setVolume: (volume: number) => void;
  setIsVoiceListening: (isListening: boolean) => void;
  addRecentTrack: (track: Track) => void;
  clearRecentTracks: () => void;
  setSearchQuery: (query: string) => void;
  setShuffleEnabled: (enabled: boolean) => void;
  setRepeatMode: (mode: RepeatMode) => void;
  toggleFavorite: (id: string) => void;
  incrementPlayCount: (id: string) => void;
  /** Fills trackAddedAt for tracks that don't have it yet (never overwrites). */
  backfillTrackAddedAt: (times: Record<string, number>) => void;
  dismissDuplicateGroup: (key: string) => void;
  /** Writes the result of merging the phone's state (see features/sync/merge-sync.ts). */
  applySyncState: (next: Pick<AppState, 'favoriteTrackIds' | 'favoriteUpdatedAt' | 'playlists' | 'deletedPlaylists' | 'playCounts' | 'lastPlayedAt'>) => void;
  createPlaylist: (name: string, trackIds: string[], coverPath?: string, id?: string) => void;
  appendTrackToPlaylist: (playlistId: string, trackId: string) => void;
  updatePlaylist: (id: string, updates: Partial<Pick<Playlist, 'name' | 'trackIds' | 'coverPath'>>) => void;
  deletePlaylist: (id: string) => void;
  setVoiceSearchEnabled: (enabled: boolean) => void;
  setVoiceSearchKey: (key: string) => void;
  setVoiceSearchLang: (lang: string) => void;
  setVoiceMicDeviceId: (id: string) => void;
  setAccentColor: (color: string) => void;
  setBgColor: (color: string) => void;
  setVibeColor: (color: string | null) => void;
  setDynamicVibeEnabled: (enabled: boolean) => void;
  setVibeIntensity: (intensity: number) => void;
  setPersonalizationOpen: (open: boolean) => void;
  setUiDensity: (density: 'compact' | 'normal') => void;
  setFontScale: (scale: 'small' | 'normal' | 'large') => void;
  setDiscordRpcEnabled: (enabled: boolean) => void;
  setCrossfadeDuration: (v: number) => void;
  setShowAlbumCovers: (v: boolean) => void;
  setAppLanguage: (lang: Language) => void;
  setPlaybackOrigin: (origin: PlaybackOrigin) => void;
  reorderPlaylists: (fromIndex: number, toIndex: number) => void;
  setRadioActive: (active: boolean) => void;
  setRadioSeedTrackId: (id: string | null) => void;
  appendRadioSessionTrack: (id: string) => void;
  clearRadioSession: () => void;
  appendRadioDownloadedTrack: (id: string) => void;
  removeRadioDownloadedTracks: (ids: string[]) => void;
  clearRadioDownloaded: () => void;
}
 
export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      source: "local",
      playbackState: "idle",
      currentTrack: null,
      libraryTracks: [],
      queue: [],
      currentQueueIndex: -1,
      shuffleOrder: [],
      shuffleHistory: [],
      progressMs: 0,
      durationMs: 0,
      volume: 100,
      isVoiceListening: false,
      recentTracks: [],
      searchQuery: "",
      shuffleEnabled: false,
      repeatMode: "off" as RepeatMode,
      playlists: [],
      favoriteTrackIds: [],
      playCounts: {},
      trackAddedAt: {},
      lastPlayedAt: {},
      dismissedDuplicateKeys: [],
      favoriteUpdatedAt: {},
      deletedPlaylists: {},
      voiceSearchEnabled: false,
      voiceSearchKey: 'v',
      voiceSearchLang: 'es-ES',
      voiceMicDeviceId: '',
      accentColor: '#ffffff',
      bgColor: '#000000',
      vibeColor: null,
      dynamicVibeEnabled: true,
      vibeIntensity: 50,
      personalizationOpen: false,
      uiDensity: 'normal' as const,
      fontScale: 'normal' as const,
      discordRpcEnabled: true,
      crossfadeDuration: 0,
      showAlbumCovers: true,
      appLanguage: 'es' as Language,
      playbackOrigin: null,
      radioActive: false,
      radioSeedTrackId: null,
      radioSessionTrackIds: [],
      radioDownloadedTrackIds: [],
 
      setSource: (source) => set({ source }),
      setPlaybackState: (playbackState) => set({ playbackState }),
      setCurrentTrack: (currentTrack) => set({ currentTrack }),
      setLibraryTracks: (libraryTracks) => set({ libraryTracks }),
      removeLibraryTracks: (ids, options) =>
        set((state) => {
          const removed = new Set(ids)
          const base = {
            libraryTracks: state.libraryTracks.filter((t) => !removed.has(t.id)),
            recentTracks:  state.recentTracks.filter((t)  => !removed.has(t.id)),
            queue:         state.queue.filter((t)         => !removed.has(t.id)),
            radioSessionTrackIds: state.radioSessionTrackIds.filter((id) => !removed.has(id)),
            currentTrack:  state.currentTrack && removed.has(state.currentTrack.id)
              ? null
              : state.currentTrack,
          }
          if (!options?.purge) return base
          const playCounts = { ...state.playCounts }
          const trackAddedAt = { ...state.trackAddedAt }
          const lastPlayedAt = { ...state.lastPlayedAt }
          for (const id of ids) {
            delete playCounts[id]
            delete trackAddedAt[id]
            delete lastPlayedAt[id]
          }
          return {
            ...base,
            favoriteTrackIds:        state.favoriteTrackIds.filter((id) => !removed.has(id)),
            playCounts,
            trackAddedAt,
            lastPlayedAt,
            radioDownloadedTrackIds: state.radioDownloadedTrackIds.filter((id) => !removed.has(id)),
          }
        }),
      remapTrackIds: (idMap, options) =>
        set((state) => {
          const remap = (id: string) => idMap[id] ?? id
          const dedupe = (ids: string[]) => Array.from(new Set(ids.map(remap)))
          const playCounts: Record<string, number> = {}
          for (const [id, count] of Object.entries(state.playCounts)) {
            const target = remap(id)
            playCounts[target] = (playCounts[target] ?? 0) + count
          }
          // Timestamps: keep the earliest "added" and the latest "played"
          const mergeTimes = (times: Record<string, number>, pick: (a: number, b: number) => number) => {
            const out: Record<string, number> = {}
            for (const [id, ts] of Object.entries(times)) {
              const target = remap(id)
              out[target] = out[target] === undefined ? ts : pick(out[target], ts)
            }
            return out
          }
          return {
            favoriteTrackIds: dedupe(state.favoriteTrackIds),
            playCounts,
            trackAddedAt: mergeTimes(state.trackAddedAt, Math.min),
            lastPlayedAt: mergeTimes(state.lastPlayedAt, Math.max),
            favoriteUpdatedAt: mergeTimes(state.favoriteUpdatedAt, Math.max),
            // Keep order and intentional duplicates inside a playlist — unless two
            // different tracks are being merged into one (duplicates cleanup)
            playlists: state.playlists.map((p) => {
              const mapped = p.trackIds.map(remap)
              if (mapped.every((id, i) => id === p.trackIds[i]) && !options?.dedupePlaylists) return p
              // Changed playlists get a new updatedAt so the sync doesn't restore the old IDs from the phone
              if (!options?.dedupePlaylists) return { ...p, trackIds: mapped, updatedAt: Date.now() }
              const targets = new Set(Object.values(idMap))
              const seen = new Set<string>()
              return {
                ...p,
                updatedAt: Date.now(),
                trackIds: mapped.filter((id) => {
                  if (!targets.has(id)) return true
                  if (seen.has(id)) return false
                  seen.add(id)
                  return true
                }),
              }
            }),
            radioDownloadedTrackIds: dedupe(state.radioDownloadedTrackIds),
            radioSessionTrackIds: dedupe(state.radioSessionTrackIds),
            radioSeedTrackId: state.radioSeedTrackId ? remap(state.radioSeedTrackId) : null,
          }
        }),
      appendLibraryTracks: (tracks) =>
        set((state) => {
          const existingIds = new Set(state.libraryTracks.map((t) => t.id));
          const existingPaths = new Set(
            state.libraryTracks.map((t) => t.localPath).filter(Boolean)
          );
          const newTracks = tracks.filter(
            (t) =>
              !existingIds.has(t.id) &&
              (!t.localPath || !existingPaths.has(t.localPath))
          );
          if (newTracks.length === 0) return {};
          const now = Date.now();
          const trackAddedAt = { ...state.trackAddedAt };
          for (const t of newTracks) trackAddedAt[t.id] ??= now;
          return { libraryTracks: [...state.libraryTracks, ...newTracks], trackAddedAt };
        }),
      updateLibraryTrack: (id, updates) =>
        set((state) => ({
          libraryTracks: state.libraryTracks.map((t) =>
            t.id === id ? { ...t, ...updates } : t
          ),
        })),
      setQueue: (queue) => set({ queue }),
      appendToQueue: (track) =>
        set((state) => {
          const newIndex = state.queue.length;
          let newShuffleOrder = state.shuffleOrder;
          if (state.shuffleEnabled) {
            // Insert the new track at a random position in the remaining shuffle order
            const order = [...state.shuffleOrder];
            const insertAt = Math.floor(Math.random() * (order.length + 1));
            order.splice(insertAt, 0, newIndex);
            newShuffleOrder = order;
          }
          return { queue: [...state.queue, track], shuffleOrder: newShuffleOrder };
        }),
      setCurrentQueueIndex: (currentQueueIndex) => set({ currentQueueIndex }),
      setShuffleOrder: (shuffleOrder) => set({ shuffleOrder }),
      setShuffleHistory: (shuffleHistory) => set({ shuffleHistory }),
      setProgressMs: (progressMs) => set({ progressMs }),
      setDurationMs: (durationMs) => set({ durationMs }),
      setVolume: (volume) => set({ volume }),
      setIsVoiceListening: (isVoiceListening) => set({ isVoiceListening }),
 
      addRecentTrack: (track) =>
        set((state) => {
          // Sacar duplicado si ya estaba, poner al principio, limitar a MAX
          const filtered = state.recentTracks.filter((t) => t.id !== track.id);
          return {
            recentTracks: [track, ...filtered].slice(0, MAX_RECENT_TRACKS),
          };
        }),
 
      clearRecentTracks: () => set({ recentTracks: [] }),

      setSearchQuery: (searchQuery) => set({ searchQuery }),

      setShuffleEnabled: (shuffleEnabled) => set((state) => {
        if (!shuffleEnabled) return { shuffleEnabled, shuffleOrder: [], shuffleHistory: [] }
        const remaining = state.queue
          .map((_, i) => i)
          .filter((i) => i > state.currentQueueIndex)
        for (let i = remaining.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1))
          ;[remaining[i], remaining[j]] = [remaining[j], remaining[i]]
        }
        return { shuffleEnabled, shuffleOrder: remaining }
      }),
      setRepeatMode: (repeatMode) => set({ repeatMode }),

      toggleFavorite: (id) =>
        set((state) => ({
          favoriteTrackIds: state.favoriteTrackIds.includes(id)
            ? state.favoriteTrackIds.filter((fid) => fid !== id)
            : [...state.favoriteTrackIds, id],
          favoriteUpdatedAt: { ...state.favoriteUpdatedAt, [id]: Date.now() },
        })),

      incrementPlayCount: (id) =>
        set((state) => ({
          playCounts: { ...state.playCounts, [id]: (state.playCounts[id] ?? 0) + 1 },
          lastPlayedAt: { ...state.lastPlayedAt, [id]: Date.now() },
        })),

      backfillTrackAddedAt: (times) =>
        set((state) => {
          const missing = Object.entries(times).filter(([id]) => state.trackAddedAt[id] === undefined);
          if (missing.length === 0) return {};
          return { trackAddedAt: { ...state.trackAddedAt, ...Object.fromEntries(missing) } };
        }),

      dismissDuplicateGroup: (key) =>
        set((state) => (state.dismissedDuplicateKeys.includes(key)
          ? {}
          : { dismissedDuplicateKeys: [...state.dismissedDuplicateKeys, key] })),

      createPlaylist: (name, trackIds, coverPath, id) =>
        set((state) => ({
          playlists: [
            ...state.playlists,
            { id: id ?? crypto.randomUUID(), name, trackIds, coverPath, createdAt: Date.now(), updatedAt: Date.now() },
          ],
        })),

      appendTrackToPlaylist: (playlistId, trackId) =>
        set((state) => ({
          playlists: state.playlists.map((p) =>
            p.id === playlistId ? { ...p, trackIds: [...p.trackIds, trackId], updatedAt: Date.now() } : p
          ),
        })),

      updatePlaylist: (id, updates) =>
        set((state) => ({
          playlists: state.playlists.map((p) => (p.id === id ? { ...p, ...updates, updatedAt: Date.now() } : p)),
        })),

      deletePlaylist: (id) =>
        set((state) => ({
          playlists: state.playlists.filter((p) => p.id !== id),
          deletedPlaylists: pruneTombstones({ ...state.deletedPlaylists, [id]: Date.now() }),
        })),

      applySyncState: (next) => set(next),

      setVoiceSearchEnabled: (voiceSearchEnabled) => set({ voiceSearchEnabled }),
      setVoiceSearchKey: (voiceSearchKey) => set({ voiceSearchKey }),
      setVoiceSearchLang: (voiceSearchLang) => set({ voiceSearchLang }),
      setVoiceMicDeviceId: (voiceMicDeviceId) => set({ voiceMicDeviceId }),
      setAccentColor: (accentColor) => set({ accentColor }),
      setBgColor: (bgColor) => set({ bgColor }),
      setVibeColor: (vibeColor) => set({ vibeColor }),
      setDynamicVibeEnabled: (dynamicVibeEnabled) => set({ dynamicVibeEnabled }),
      setVibeIntensity: (vibeIntensity) => set({ vibeIntensity }),
      setPersonalizationOpen: (personalizationOpen) => set({ personalizationOpen }),
      setUiDensity: (uiDensity) => set({ uiDensity }),
      setFontScale: (fontScale) => set({ fontScale }),
      setDiscordRpcEnabled: (discordRpcEnabled) => set({ discordRpcEnabled }),
      setCrossfadeDuration: (crossfadeDuration) => set({ crossfadeDuration }),
      setShowAlbumCovers: (showAlbumCovers) => set({ showAlbumCovers }),
      setAppLanguage: (appLanguage) => set({ appLanguage }),
      setPlaybackOrigin: (playbackOrigin) => set({ playbackOrigin }),
      reorderPlaylists: (fromIndex, toIndex) =>
        set((state) => {
          const next = [...state.playlists]
          const [moved] = next.splice(fromIndex, 1)
          next.splice(toIndex, 0, moved)
          return { playlists: next }
        }),
      setRadioActive: (radioActive) => set({ radioActive }),
      setRadioSeedTrackId: (radioSeedTrackId) => set({ radioSeedTrackId }),
      appendRadioSessionTrack: (id) =>
        set((s) => ({ radioSessionTrackIds: [...s.radioSessionTrackIds, id] })),
      clearRadioSession: () => set({ radioSessionTrackIds: [], radioActive: false, radioSeedTrackId: null }),
      appendRadioDownloadedTrack: (id) =>
        set((s) => (s.radioDownloadedTrackIds.includes(id)
          ? {}
          : { radioDownloadedTrackIds: [...s.radioDownloadedTrackIds, id] })),
      removeRadioDownloadedTracks: (ids) =>
        set((s) => {
          const toRemove = new Set(ids)
          return { radioDownloadedTrackIds: s.radioDownloadedTrackIds.filter((id) => !toRemove.has(id)) }
        }),
      clearRadioDownloaded: () => set({ radioDownloadedTrackIds: [] }),
    }),
    {
      name: "music-player-store",
      storage: createSkipUnchangedStorage(),
      partialize: (state) => {
        return {
          libraryTracks: persistLibrary(state.libraryTracks),
          recentTracks: persistRecents(state.recentTracks),
          queue: persistQueue(state.queue),
          currentQueueIndex: state.currentQueueIndex,
          currentTrack: persistCurrentTrack(state.currentTrack),
          volume: state.volume,
          searchQuery: state.searchQuery,
          shuffleEnabled: state.shuffleEnabled,
          repeatMode: state.repeatMode,
          playlists: state.playlists,
          favoriteTrackIds: state.favoriteTrackIds,
          playCounts: state.playCounts,
          trackAddedAt: state.trackAddedAt,
          lastPlayedAt: state.lastPlayedAt,
          dismissedDuplicateKeys: state.dismissedDuplicateKeys,
          favoriteUpdatedAt: state.favoriteUpdatedAt,
          deletedPlaylists: state.deletedPlaylists,
          voiceSearchEnabled: state.voiceSearchEnabled,
          voiceSearchKey: state.voiceSearchKey,
          voiceSearchLang: state.voiceSearchLang,
          voiceMicDeviceId: state.voiceMicDeviceId,
          accentColor: state.accentColor,
          bgColor: state.bgColor,
          dynamicVibeEnabled: state.dynamicVibeEnabled,
          vibeIntensity: state.vibeIntensity,
          personalizationOpen: state.personalizationOpen,
          uiDensity: state.uiDensity,
          fontScale: state.fontScale,
          discordRpcEnabled: state.discordRpcEnabled,
          crossfadeDuration: state.crossfadeDuration,
          showAlbumCovers: state.showAlbumCovers,
          radioDownloadedTrackIds: state.radioDownloadedTrackIds,
          appLanguage: state.appLanguage,
        };
      },
      merge: (persistedState, currentState) => {
        const typedPersisted = (persistedState as Partial<AppState>) ?? {};

        // Playlists are the only truly irreplaceable slice: library tracks are
        // re-derived from disk on startup (scanAndImportDir) and their IDs are
        // path-deterministic, but playlist curation (which song lives in which
        // playlist) exists only here. Parse it in its own try-catch so a corrupt
        // track can never take the playlists down as collateral.
        const persistedPlaylists: Playlist[] = (() => {
          try {
            const rawPlaylists = typedPersisted.playlists
            return Array.isArray(rawPlaylists) ? (rawPlaylists as Playlist[]) : []
          } catch (err) {
            console.error("[store] playlist rehydration failed, keeping current:", err);
            return currentState.playlists;
          }
        })();

        try {
          const migrateId = (id: string): string => {
            try {
              return /^local-.+-\d+-\d+$/.test(id) ? id.replace(/-\d+$/, "") : id;
            } catch {
              return id;
            }
          };

          const rehydrateTrack = (track: Track): Track => ({
            ...track,
            id: migrateId(track.id),
            uri: track.localPath ? localPathToFileUri(track.localPath) : track.uri,
            title: cleanStoredTitle(track.title),
          });

          const rawLibrary = typedPersisted.libraryTracks;
          const rawRecents = typedPersisted.recentTracks;
          const rawQueue = typedPersisted.queue;

          const persistedLibrary = Array.isArray(rawLibrary)
            ? rawLibrary.map(rehydrateTrack)
            : [];
          const persistedRecents = Array.isArray(rawRecents)
            ? rawRecents.map(rehydrateTrack)
            : [];
          const persistedQueue = Array.isArray(rawQueue)
            ? rawQueue.map(rehydrateTrack)
            : [];
          const persistedCurrentTrack = typedPersisted.currentTrack
            ? rehydrateTrack(typedPersisted.currentTrack)
            : null;

          return {
            ...currentState,
            ...typedPersisted,
            libraryTracks: persistedLibrary,
            recentTracks: persistedRecents,
            queue: persistedQueue,
            currentQueueIndex: typedPersisted.currentQueueIndex ?? -1,
            currentTrack: persistedCurrentTrack,
            playlists: persistedPlaylists,
            appLanguage: (typedPersisted.appLanguage === 'en' || typedPersisted.appLanguage === 'es')
              ? typedPersisted.appLanguage
              : currentState.appLanguage,
            playbackState: "idle",
            progressMs: 0,
            durationMs: 0,
          };
        } catch (err) {
          console.error("[store] track merge failed, using current state:", err);
          // Tracks failed, but playlists were parsed independently above — keep
          // them so a bad track doesn't wipe the user's curation.
          return { ...currentState, playlists: persistedPlaylists };
        }
      },
    }
  )
);
