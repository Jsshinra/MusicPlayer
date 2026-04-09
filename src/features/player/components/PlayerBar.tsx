import { ChangeEvent } from "react";
import { playerOrchestrator } from "../../../core/player/player-orchestrator";
import { useAppStore } from "../../../app/store/useAppStore";
import { formatMsToClock } from "../../../shared/utils/format-time";

export function PlayerBar() {
  const currentTrack = useAppStore((state) => state.currentTrack);
  const playbackState = useAppStore((state) => state.playbackState);
  const progressMs = useAppStore((state) => state.progressMs);
  const durationMs = useAppStore((state) => state.durationMs);
  const volume = useAppStore((state) => state.volume);
  const queue = useAppStore((state) => state.queue);
  const currentQueueIndex = useAppStore((state) => state.currentQueueIndex);
  const hasTrack = currentTrack !== null;
  const canGoPrevious = currentQueueIndex > 0;
  const canGoNext = currentQueueIndex >= 0 && currentQueueIndex < queue.length - 1;
  const queuePosition =
    queue.length > 0 && currentQueueIndex >= 0
      ? `${currentQueueIndex + 1} / ${queue.length}`
      : "- / -";
  const seekMax = durationMs > 0 ? durationMs : 1;
  const seekValue = Math.min(progressMs, seekMax);

  const handleSeek = (event: ChangeEvent<HTMLInputElement>) => {
    const targetMs = Number(event.currentTarget.value);
    void playerOrchestrator.seek(targetMs);
  };

  const handleVolumeChange = (event: ChangeEvent<HTMLInputElement>) => {
    const targetVolume = Number(event.currentTarget.value);
    void playerOrchestrator.setVolume(targetVolume);
  };

  return (
    <footer className="border-t border-zinc-800 bg-zinc-950 px-6 py-4">
      <div className="mb-4 flex items-center justify-between gap-4">
        <div className="min-w-0">
          {currentTrack ? (
            <div>
              <div className="truncate text-sm font-semibold text-white">{currentTrack.title}</div>
              <div className="truncate text-xs text-zinc-400">
                {currentTrack.artist} - Queue {queuePosition}
              </div>
            </div>
          ) : (
            <div className="text-sm text-zinc-500">No track playing</div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm font-medium text-zinc-300 transition-colors hover:border-zinc-700 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
            onClick={() => {
              void playerOrchestrator.previous();
            }}
            disabled={!canGoPrevious}
          >
            Prev
          </button>
          <button
            type="button"
            className="rounded-lg bg-white px-4 py-2 text-sm font-semibold text-black transition-colors hover:bg-zinc-200 disabled:cursor-not-allowed disabled:opacity-40"
            onClick={() => {
              if (playbackState === "playing") {
                void playerOrchestrator.pause();
                return;
              }
              void playerOrchestrator.resume();
            }}
            disabled={!hasTrack}
          >
            {playbackState === "playing" ? "Pause" : "Play"}
          </button>
          <button
            type="button"
            className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm font-medium text-zinc-300 transition-colors hover:border-zinc-700 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
            onClick={() => {
              void playerOrchestrator.next();
            }}
            disabled={!canGoNext}
          >
            Next
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] font-medium tracking-wide text-zinc-300">
            {playbackState.toUpperCase()}
          </span>
          <span className="text-xs text-zinc-400">Vol</span>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={volume}
            onChange={handleVolumeChange}
            className="h-1.5 w-28 cursor-pointer accent-white"
          />
          <span className="w-8 text-right text-xs text-zinc-400">{volume}</span>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <span className="w-10 text-right text-xs text-zinc-400">{formatMsToClock(progressMs)}</span>
        <input
          type="range"
          min={0}
          max={seekMax}
          step={250}
          value={seekValue}
          onChange={handleSeek}
          disabled={!hasTrack}
          className="h-1.5 flex-1 cursor-pointer accent-white disabled:cursor-not-allowed disabled:opacity-40"
        />
        <span className="w-10 text-xs text-zinc-400">{formatMsToClock(durationMs)}</span>
      </div>
    </footer>
  );
}
