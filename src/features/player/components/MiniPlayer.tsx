import { ChangeEvent } from "react";
import { playerOrchestrator } from "../../../core/player/player-orchestrator";
import { useAppStore } from "../../../app/store/useAppStore";

function IconPlay() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
      <path d="M3 2.5l11 5.5-11 5.5V2.5z" />
    </svg>
  );
}

function IconPause() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
      <path d="M3 2h3.5v12H3V2zm6.5 0H13v12H9.5V2z" />
    </svg>
  );
}

function IconPrev() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
      <path d="M3 3h1.5v10H3V3zm2.5 5 7-4.5v9L5.5 8z" />
    </svg>
  );
}

function IconNext() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
      <path d="M11.5 3H13v10h-1.5V3zm-9 0 7 5-7 5V3z" />
    </svg>
  );
}

function IconExpand() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor">
      <path d="M1.5 1h4a.5.5 0 0 1 0 1H2.707L6.854 6.146a.5.5 0 1 1-.708.708L2 2.707V5.5a.5.5 0 0 1-1 0v-4A.5.5 0 0 1 1.5 1zm13 0a.5.5 0 0 1 .5.5v4a.5.5 0 0 1-1 0V2.707l-4.146 4.147a.5.5 0 0 1-.708-.708L13.293 2H10.5a.5.5 0 0 1 0-1h4zM1 10.5a.5.5 0 0 1 .5-.5h3a.5.5 0 0 1 0 1H2.707l4.147 4.146a.5.5 0 0 1-.708.708L2 11.707V14.5a.5.5 0 0 1-1 0v-4zm14.5-.5a.5.5 0 0 1 .5.5v4a.5.5 0 0 1-1 0v-2.793l-4.146 4.147a.5.5 0 0 1-.708-.708L14.293 11H11.5a.5.5 0 0 1 0-1h4z"/>
    </svg>
  );
}

function IconClose() {
  return (
    <svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor">
      <path d="M2.146 2.854a.5.5 0 1 1 .708-.708L8 7.293l5.146-5.147a.5.5 0 0 1 .708.708L8.707 8l5.147 5.146a.5.5 0 0 1-.708.708L8 8.707l-5.146 5.147a.5.5 0 0 1-.708-.708L7.293 8 2.146 2.854z"/>
    </svg>
  );
}

interface MiniPlayerProps {
  onClose: () => void;
  onExpand: () => void;
}

export function MiniPlayer({ onClose, onExpand }: MiniPlayerProps) {
  const currentTrack      = useAppStore((s) => s.currentTrack);
  const playbackState     = useAppStore((s) => s.playbackState);
  const progressMs        = useAppStore((s) => s.progressMs);
  const durationMs        = useAppStore((s) => s.durationMs);
  const queue             = useAppStore((s) => s.queue);
  const currentQueueIndex = useAppStore((s) => s.currentQueueIndex);

  const isPlaying  = playbackState === "playing";
  const hasTrack   = currentTrack !== null;
  const canGoPrev  = currentQueueIndex > 0;
  const canGoNext  = currentQueueIndex >= 0 && currentQueueIndex < queue.length - 1;
  const seekMax    = durationMs > 0 ? durationMs : 1;
  const seekValue  = Math.min(progressMs, seekMax);
  const progressPct = ((seekValue / seekMax) * 100).toFixed(2);

  const handleSeek = (e: ChangeEvent<HTMLInputElement>) =>
    void playerOrchestrator.seek(Number(e.currentTarget.value));

  const handlePlayPause = () => {
    if (isPlaying) void playerOrchestrator.pause();
    else void playerOrchestrator.resume();
  };

  return (
    <div className="fixed bottom-4 right-4 z-50 w-72 rounded-2xl border border-zinc-800 bg-zinc-950/95 backdrop-blur-sm shadow-2xl overflow-hidden">

      {/* Progress bar */}
      <div className="relative h-[3px] bg-zinc-800 group">
        <div
          className="h-full transition-none"
          style={{ width: `${progressPct}%`, backgroundColor: 'var(--accent)' }}
        />
        <input
          type="range"
          min={0}
          max={seekMax}
          step={250}
          value={seekValue}
          onChange={handleSeek}
          disabled={!hasTrack}
          aria-label="Seek"
          className="absolute inset-0 w-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
        />
      </div>

      {/* Main row */}
      <div className="flex items-center gap-3 px-3 py-3">

        {/* Artwork */}
        <button
          type="button"
          onClick={onExpand}
          disabled={!hasTrack}
          aria-label="Expand now playing"
          className="shrink-0 h-12 w-12 rounded-xl overflow-hidden bg-zinc-900 border border-zinc-800 flex items-center justify-center disabled:cursor-default hover:ring-1 hover:ring-zinc-600 transition-all"
        >
          {currentTrack?.artworkUrl ? (
            <img src={currentTrack.artworkUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor" className="text-zinc-700">
              <path d="M9 3a1 1 0 0 0-2 0v5.5a2.5 2.5 0 1 0 2 2.45V3zM8 12.5a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z"/>
            </svg>
          )}
        </button>

        {/* Track info */}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-white leading-tight">
            {currentTrack?.title ?? "Nothing playing"}
          </p>
          <p className="truncate text-xs text-zinc-500 mt-0.5">
            {currentTrack?.artist ?? "—"}
          </p>
        </div>

        {/* Controls */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            aria-label="Previous"
            onClick={() => void playerOrchestrator.previous()}
            disabled={!canGoPrev}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-500 hover:text-white disabled:opacity-25 disabled:cursor-not-allowed transition-colors"
          >
            <IconPrev />
          </button>

          <button
            type="button"
            aria-label={isPlaying ? "Pause" : "Play"}
            onClick={handlePlayPause}
            disabled={!hasTrack}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-zinc-700 bg-zinc-900 text-white hover:border-zinc-500 hover:bg-zinc-800 active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
          >
            {isPlaying ? <IconPause /> : <IconPlay />}
          </button>

          <button
            type="button"
            aria-label="Next"
            onClick={() => void playerOrchestrator.next()}
            disabled={!canGoNext}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-500 hover:text-white disabled:opacity-25 disabled:cursor-not-allowed transition-colors"
          >
            <IconNext />
          </button>
        </div>
      </div>

      {/* Expand + close — top-right corner */}
      <div className="absolute top-2 right-2 flex gap-0.5">
        <button
          type="button"
          onClick={onExpand}
          aria-label="Expand to full player"
          className="flex h-5 w-5 items-center justify-center rounded text-zinc-600 hover:text-zinc-300 transition-colors"
        >
          <IconExpand />
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close mini player"
          className="flex h-5 w-5 items-center justify-center rounded text-zinc-600 hover:text-zinc-300 transition-colors"
        >
          <IconClose />
        </button>
      </div>

    </div>
  );
}
