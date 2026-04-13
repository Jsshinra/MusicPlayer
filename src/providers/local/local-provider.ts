import { MusicProvider } from "../../core/player/music-provider";
import { Track, PlaybackState, SourceType } from "../../shared/types/music";

export class LocalProvider implements MusicProvider {
  public readonly source: SourceType = "local";
  private audio: HTMLAudioElement | null = null;
  private currentTrack: Track | null = null;
  private playbackState: PlaybackState = "idle";
  private volume = 100;

  constructor() {}

  /**
   * Initializes the internal HTMLAudioElement and attaches listeners.
   */
  public async initialize(): Promise<void> {
    if (this.audio) return;
    
    this.audio = new Audio();
    this.audio.volume = this.volume / 100;
    this.setupEventListeners();
  }

  private setupEventListeners() {
    if (!this.audio) return;

    this.audio.onplay = () => {
      this.playbackState = "playing";
    };

    this.audio.onpause = () => {
      this.playbackState = "paused";
    };

    this.audio.onended = () => {
      this.playbackState = "idle";
      this.currentTrack = null;
      this.audio!.currentTime = 0;
    };

    this.audio.onerror = (e) => {
      console.error("LocalProvider Audio Error:", e);
      this.playbackState = "error";
    };
  }

  public async search(_query: string): Promise<Track[]> {
    // Placeholder for Phase 2: return empty library
    return [];
  }

  public async play(track: Track): Promise<void> {
    if (!this.audio) {
      await this.initialize();
    }
    
    if (this.currentTrack?.id !== track.id) {
       this.currentTrack = track;
       this.audio!.src = track.uri;
    }

    try {
      await this.audio!.play();
    } catch (error) {
      this.playbackState = "error";
      console.error("LocalProvider failed to play:", error);
      throw error;
    }
  }

  public async pause(): Promise<void> {
    if (this.audio) {
      this.audio.pause();
    }
  }

  public async resume(): Promise<void> {
    if (this.audio) {
      try {
        await this.audio.play();
      } catch (error) {
        console.error("LocalProvider failed to resume:", error);
      }
    }
  }

  public async next(): Promise<void> {
    // Placeholder: No-op for Phase 2 (no queue manager)
    console.log("LocalProvider: next() placeholder executed");
  }

  public async previous(): Promise<void> {
    // Placeholder: No-op for Phase 2 (no queue manager)
    console.log("LocalProvider: previous() placeholder executed");
  }

  public async seek(positionMs: number): Promise<void> {
    if (this.audio) {
      this.audio.currentTime = positionMs / 1000;
    }
  }

  public async setVolume(volume: number): Promise<void> {
    this.volume = Math.max(0, Math.min(100, volume));

    if (this.audio) {
      // Audio.volume expects a value between 0.0 and 1.0
      this.audio.volume = this.volume / 100;
    }
  }

  /** Temporarily silence or restore audio without changing the stored volume. */
  public setMuted(muted: boolean): void {
    if (this.audio) {
      this.audio.volume = muted ? 0 : this.volume / 100;
    }
  }

  public async getCurrentTrack(): Promise<Track | null> {
    return this.currentTrack;
  }

  public async getPlaybackState(): Promise<PlaybackState> {
    return this.playbackState;
  }

  public async getProgressMs(): Promise<number> {
    if (!this.audio) {
      return 0;
    }

    return Math.floor(this.audio.currentTime * 1000);
  }

  public async getDurationMs(): Promise<number> {
    if (!this.audio || !Number.isFinite(this.audio.duration) || this.audio.duration <= 0) {
      return 0;
    }

    return Math.floor(this.audio.duration * 1000);
  }

  public async dispose(): Promise<void> {
    if (this.audio) {
      this.audio.pause();
      this.audio.onplay = null;
      this.audio.onpause = null;
      this.audio.onended = null;
      this.audio.onerror = null;
      this.audio = null;
    }
    this.currentTrack = null;
    this.playbackState = "idle";
  }
}

// Named export for a clean instance
export const localProvider = new LocalProvider();
