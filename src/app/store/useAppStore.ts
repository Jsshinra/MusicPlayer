import { create } from "zustand";
import { SourceType, PlaybackState, Track } from "../../shared/types/music";

interface AppState {
  source: SourceType;
  playbackState: PlaybackState;
  currentTrack: Track | null;
  volume: number;
  isVoiceListening: boolean;

  setSource: (source: SourceType) => void;
  setPlaybackState: (state: PlaybackState) => void;
  setCurrentTrack: (track: Track | null) => void;
  setVolume: (volume: number) => void;
  setIsVoiceListening: (isListening: boolean) => void;
}

export const useAppStore = create<AppState>((set) => ({
  source: "local",
  playbackState: "idle",
  currentTrack: null,
  volume: 100,
  isVoiceListening: false,

  setSource: (source) => set({ source }),
  setPlaybackState: (playbackState) => set({ playbackState }),
  setCurrentTrack: (currentTrack) => set({ currentTrack }),
  setVolume: (volume) => set({ volume }),
  setIsVoiceListening: (isVoiceListening) => set({ isVoiceListening }),
}));
