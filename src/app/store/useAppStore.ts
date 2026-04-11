import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { SourceType, PlaybackState, Track } from "../../shared/types/music";
import { localPathToFileUri } from "../../shared/utils/local-file-uri";
 
const MAX_RECENT_TRACKS = 20;
 
interface AppState {
  source: SourceType;
  playbackState: PlaybackState;
  currentTrack: Track | null;
  libraryTracks: Track[];
  queue: Track[];
  currentQueueIndex: number;
  progressMs: number;
  durationMs: number;
  volume: number;
  isVoiceListening: boolean;
  recentTracks: Track[];
  searchQuery: string;
 
  setSource: (source: SourceType) => void;
  setPlaybackState: (state: PlaybackState) => void;
  setCurrentTrack: (track: Track | null) => void;
  setLibraryTracks: (tracks: Track[]) => void;
  appendLibraryTracks: (tracks: Track[]) => void;
  setQueue: (queue: Track[]) => void;
  setCurrentQueueIndex: (index: number) => void;
  setProgressMs: (progressMs: number) => void;
  setDurationMs: (durationMs: number) => void;
  setVolume: (volume: number) => void;
  setIsVoiceListening: (isListening: boolean) => void;
  addRecentTrack: (track: Track) => void;
  clearRecentTracks: () => void;
  setSearchQuery: (query: string) => void;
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
      progressMs: 0,
      durationMs: 0,
      volume: 100,
      isVoiceListening: false,
      recentTracks: [],
      searchQuery: "",
 
      setSource: (source) => set({ source }),
      setPlaybackState: (playbackState) => set({ playbackState }),
      setCurrentTrack: (currentTrack) => set({ currentTrack }),
      setLibraryTracks: (libraryTracks) => set({ libraryTracks }),
      appendLibraryTracks: (tracks) =>
        set((state) => ({
          libraryTracks: [...state.libraryTracks, ...tracks],
        })),
      setQueue: (queue) => set({ queue }),
      setCurrentQueueIndex: (currentQueueIndex) => set({ currentQueueIndex }),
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
    }),
    {
      name: "music-player-store",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => {
        const persistedLibrary = state.libraryTracks
          .filter((track) => Boolean(track.localPath))
          .map((track) => ({
            ...track,
            uri: track.localPath ? localPathToFileUri(track.localPath) : track.uri,
          }));
 
        const persistedRecents = state.recentTracks
          .filter((track) => Boolean(track.localPath))
          .map((track) => ({
            ...track,
            uri: track.localPath ? localPathToFileUri(track.localPath) : track.uri,
          }));
 
        return {
          libraryTracks: persistedLibrary,
          recentTracks: persistedRecents,
          volume: state.volume,
          searchQuery: state.searchQuery,
        };
      },
      merge: (persistedState, currentState) => {
        const typedPersisted = (persistedState as Partial<AppState>) ?? {};
 
        const rehydrateTrack = (track: Track): Track => ({
          ...track,
          uri: track.localPath ? localPathToFileUri(track.localPath) : track.uri,
        });
 
        const persistedLibrary = (typedPersisted.libraryTracks ?? []).map(rehydrateTrack);
        const persistedRecents = (typedPersisted.recentTracks ?? []).map(rehydrateTrack);
 
        return {
          ...currentState,
          ...typedPersisted,
          libraryTracks: persistedLibrary,
          recentTracks: persistedRecents,
          queue: [],
          currentQueueIndex: -1,
          currentTrack: null,
          playbackState: "idle",
          progressMs: 0,
          durationMs: 0,
        };
      },
    }
  )
);
