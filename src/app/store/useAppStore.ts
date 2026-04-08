import { create } from "zustand";
import { SourceType, PlaybackState, Track } from "../../shared/types/music";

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
  appendLibraryTracks: (tracks: Track[]) => void;
  setQueue: (queue: Track[]) => void;
  setCurrentQueueIndex: (index: number) => void;
  setProgressMs: (progressMs: number) => void;
  setDurationMs: (durationMs: number) => void;
  setVolume: (volume: number) => void;
  setIsVoiceListening: (isListening: boolean) => void;
}

export const useAppStore = create<AppState>((set) => ({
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
}));
