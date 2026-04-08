import { useAppStore } from "../../app/store/useAppStore";
import { SourceType, Track, PlaybackState } from "../../shared/types/music";
import { MusicProvider } from "./music-provider";

export class PlayerOrchestrator {
  private static instance: PlayerOrchestrator;
  private providers: Map<SourceType, MusicProvider> = new Map();
  private initializedProviders: Set<SourceType> = new Set();
  private activeSource: SourceType | null = null;
  private syncIntervalId: number | null = null;
  private readonly syncIntervalMs = 250;

  private constructor() {}

  public static getInstance(): PlayerOrchestrator {
    if (!PlayerOrchestrator.instance) {
      PlayerOrchestrator.instance = new PlayerOrchestrator();
    }
    return PlayerOrchestrator.instance;
  }

  public registerProvider(source: SourceType, provider: MusicProvider): void {
    if (provider.source !== source) {
      throw new Error(
        `Provider source mismatch: expected ${source}, got ${provider.source}`
      );
    }

    this.providers.set(source, provider);
  }

  public async setActiveProvider(source: SourceType): Promise<void> {
    const provider = this.providers.get(source);

    if (!provider) {
      throw new Error(`Provider for source ${source} not registered.`);
    }

    if (this.activeSource && this.activeSource !== source) {
      const prevProvider = this.providers.get(this.activeSource);
      if (prevProvider) {
        try {
          await prevProvider.pause();
        } catch (error) {
          console.warn(`Could not pause previous provider ${this.activeSource}:`, error);
        }
      }
    }

    try {
      if (!this.initializedProviders.has(source)) {
        await provider.initialize();
        this.initializedProviders.add(source);
      }

      this.activeSource = source;
      const store = useAppStore.getState();
      store.setSource(source);
      await provider.setVolume(store.volume);

      await this.syncStoreWithProvider();
      this.startSyncLoop();
    } catch (error) {
      console.error(`Failed to initialize provider ${source}:`, error);
      throw error;
    }
  }

  private get activeProvider(): MusicProvider {
    if (!this.activeSource) {
      throw new Error("No active provider selected.");
    }

    const provider = this.providers.get(this.activeSource);

    if (!provider) {
      throw new Error(`Active provider ${this.activeSource} is not registered.`);
    }

    return provider;
  }

  private async syncStoreWithProvider(): Promise<void> {
    if (!this.activeSource) return;

    const provider = this.activeProvider;
    const store = useAppStore.getState();

    const [currentTrack, playbackState, progressMs, durationMs] = await Promise.all([
      provider.getCurrentTrack(),
      provider.getPlaybackState(),
      provider.getProgressMs(),
      provider.getDurationMs(),
    ]);

    store.setCurrentTrack(currentTrack);
    store.setPlaybackState(playbackState);
    store.setProgressMs(progressMs);
    store.setDurationMs(durationMs);
  }

  private startSyncLoop(): void {
    this.stopSyncLoop();

    this.syncIntervalId = window.setInterval(() => {
      void this.syncStoreWithProvider();
    }, this.syncIntervalMs);
  }

  private stopSyncLoop(): void {
    if (this.syncIntervalId === null) {
      return;
    }

    window.clearInterval(this.syncIntervalId);
    this.syncIntervalId = null;
  }

  public async play(track: Track): Promise<void> {
    if (track.source !== this.activeSource) {
      await this.setActiveProvider(track.source);
    }

    await this.activeProvider.play(track);
    await this.syncStoreWithProvider();
  }

  public async pause(): Promise<void> {
    await this.activeProvider.pause();
    await this.syncStoreWithProvider();
  }

  public async resume(): Promise<void> {
    await this.activeProvider.resume();
    await this.syncStoreWithProvider();
  }

  public async next(): Promise<void> {
    await this.activeProvider.next();
    await this.syncStoreWithProvider();
  }

  public async previous(): Promise<void> {
    await this.activeProvider.previous();
    await this.syncStoreWithProvider();
  }

  public async seek(positionMs: number): Promise<void> {
    await this.activeProvider.seek(positionMs);
    await this.syncStoreWithProvider();
  }

  public async setVolume(volume: number): Promise<void> {
    const normalizedVolume = Math.max(0, Math.min(100, volume));
    useAppStore.getState().setVolume(normalizedVolume);

    if (!this.activeSource) {
      return;
    }

    await this.activeProvider.setVolume(normalizedVolume);
  }

  public async getCurrentTrack(): Promise<Track | null> {
    try {
      return await this.activeProvider.getCurrentTrack();
    } catch {
      return null;
    }
  }

  public async getPlaybackState(): Promise<PlaybackState> {
    try {
      return await this.activeProvider.getPlaybackState();
    } catch {
      return "idle";
    }
  }

  public async dispose(): Promise<void> {
    this.stopSyncLoop();

    const providerDisposals = Array.from(this.providers.values()).map((provider) =>
      provider.dispose()
    );
    await Promise.allSettled(providerDisposals);

    this.initializedProviders.clear();
    this.activeSource = null;

    const store = useAppStore.getState();
    store.setCurrentTrack(null);
    store.setPlaybackState("idle");
    store.setProgressMs(0);
    store.setDurationMs(0);
  }
}

export const playerOrchestrator = PlayerOrchestrator.getInstance();
