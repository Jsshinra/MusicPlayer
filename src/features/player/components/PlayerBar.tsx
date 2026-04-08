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
  const hasTrack = currentTrack !== null;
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
    <footer className="border-t border-neutral-800 bg-black px-6 py-4">
      <div className="mb-3 flex items-center justify-between gap-4">
        <div className="min-w-0">
          {currentTrack ? (
            <div>
              <div className="truncate text-sm font-medium text-white">{currentTrack.title}</div>
              <div className="truncate text-xs text-neutral-400">{currentTrack.artist}</div>
            </div>
          ) : (
            <div className="text-sm text-neutral-500">No track playing</div>
          )}
        </div>

        <button
          type="button"
          className="rounded-full bg-emerald-500 px-4 py-2 text-sm font-semibold text-black disabled:cursor-not-allowed disabled:opacity-50"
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

        <div className="flex items-center gap-2">
          <span className="text-xs text-neutral-400">Vol</span>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={volume}
            onChange={handleVolumeChange}
            className="h-1 w-28 cursor-pointer accent-emerald-500"
          />
          <span className="w-8 text-right text-xs text-neutral-400">{volume}</span>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <span className="w-10 text-right text-xs text-neutral-400">
          {formatMsToClock(progressMs)}
        </span>
        <input
          type="range"
          min={0}
          max={seekMax}
          step={250}
          value={seekValue}
          onChange={handleSeek}
          disabled={!hasTrack}
          className="h-1 flex-1 cursor-pointer accent-emerald-500 disabled:cursor-not-allowed disabled:opacity-60"
        />
        <span className="w-10 text-xs text-neutral-400">{formatMsToClock(durationMs)}</span>
      </div>
    </footer>
  );
}
