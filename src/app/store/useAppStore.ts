import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { SourceType, PlaybackState, Track } from "../../shared/types/music";
import { localPathToFileUri } from "../../shared/utils/local-file-uri";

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

        return {
          libraryTracks: persistedLibrary,
          volume: state.volume,
        };
      },
      merge: (persistedState, currentState) => {
        const typedPersisted = (persistedState as Partial<AppState>) ?? {};
        const persistedLibrary = (typedPersisted.libraryTracks ?? []).map((track) => ({
          ...track,
          uri: track.localPath ? localPathToFileUri(track.localPath) : track.uri,
        }));

        return {
          ...currentState,
          ...typedPersisted,
          libraryTracks: persistedLibrary,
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
