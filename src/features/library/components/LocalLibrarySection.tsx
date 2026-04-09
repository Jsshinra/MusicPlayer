import { useEffect, useRef, useState } from "react";
import { useAppStore } from "../../../app/store/useAppStore";
import { useLocalLibrary } from "../hooks/useLocalLibrary";
import type { Track } from "../../../shared/types/music";

/* ── Icons ─────────────────────────────────────────────────── */

function IconPlay() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M3 2.5l11 5.5-11 5.5V2.5z" />
    </svg>
  );
}

function IconPlaying() {
  /* Animated bars — track is playing */
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <rect x="1"  y="5" width="3" height="6" rx="1" opacity="0.9" />
      <rect x="6"  y="3" width="3" height="10" rx="1" opacity="0.7" />
      <rect x="11" y="6" width="3" height="5" rx="1" opacity="0.5" />
    </svg>
  );
}

function IconRemove() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M6 2a1 1 0 0 0-1 1H2.5a.5.5 0 0 0 0 1H3v9a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V4h.5a.5.5 0 0 0 0-1H11a1 1 0 0 0-1-1H6zm1 3.5a.5.5 0 0 1 1 0v6a.5.5 0 0 1-1 0v-6zm3 0a.5.5 0 0 1 1 0v6a.5.5 0 0 1-1 0v-6z" />
    </svg>
  );
}

function IconAdd() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M8 1.5a.5.5 0 0 1 .5.5v5.5H14a.5.5 0 0 1 0 1H8.5V14a.5.5 0 0 1-1 0V8.5H2a.5.5 0 0 1 0-1h5.5V2a.5.5 0 0 1 .5-.5z" />
    </svg>
  );
}

/* ── Track row ─────────────────────────────────────────────── */

interface TrackRowProps {
  track: Track;
  index: number;
  isCurrentTrack: boolean;
  playbackState: string;
  onPlay: (track: Track) => void;
  onRemove: (track: Track) => void;
}

function TrackRow({
  track,
  index,
  isCurrentTrack,
  playbackState,
  onPlay,
  onRemove,
}: TrackRowProps) {
  const isPlaying = isCurrentTrack && playbackState === "playing";

  return (
    <li className="group relative">
      <div
        className={[
          "flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors duration-100",
          isCurrentTrack
            ? "bg-zinc-800/70"
            : "hover:bg-zinc-800/40",
        ].join(" ")}
      >
        {/* Index / play indicator */}
        <div className="flex w-6 shrink-0 items-center justify-center">
          {isCurrentTrack ? (
            <span className={isPlaying ? "text-white" : "text-zinc-400"}>
              <IconPlaying />
            </span>
          ) : (
            <>
              <span className="text-xs text-zinc-600 tabular-nums group-hover:hidden">
                {index + 1}
              </span>
              <span className="hidden text-zinc-400 group-hover:block">
                <IconPlay />
              </span>
            </>
          )}
        </div>

        {/* Main click area */}
        <button
          type="button"
          className="min-w-0 flex-1 text-left"
          onClick={() => onPlay(track)}
          aria-label={`Play ${track.title}`}
        >
          <span
            className={[
              "block truncate text-sm font-medium leading-tight",
              isCurrentTrack ? "text-white" : "text-zinc-200",
            ].join(" ")}
          >
            {track.title}
          </span>
          <span className="block truncate text-xs text-zinc-500 leading-tight mt-0.5">
            {track.artist ?? "Unknown artist"}
          </span>
        </button>

        {/* Remove button — visible only on hover */}
        <button
          type="button"
          aria-label={`Remove ${track.title}`}
          onClick={() => onRemove(track)}
          className="shrink-0 text-zinc-700 opacity-0 transition-opacity duration-100 hover:text-zinc-300 group-hover:opacity-100"
        >
          <IconRemove />
        </button>
      </div>
    </li>
  );
}

/* ── Empty state ───────────────────────────────────────────── */

function EmptyState({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-zinc-800 py-16 text-center">
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900 text-zinc-600">
        <svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor">
          <path d="M9 3a1 1 0 0 0-1-1H3a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h5v-1H3V3h5v1h1V3zM13 8l-4-4v3H6v2h3v3l4-4z" />
        </svg>
      </div>
      <p className="text-sm text-zinc-500">No songs imported yet</p>
      <button
        type="button"
        onClick={onAdd}
        className="mt-4 text-xs text-zinc-600 underline underline-offset-4 hover:text-zinc-300 transition-colors"
      >
        Add your first song
      </button>
    </div>
  );
}

/* ── Main section ──────────────────────────────────────────── */

export function LocalLibrarySection() {
  const currentTrack = useAppStore((s) => s.currentTrack);
  const playbackState = useAppStore((s) => s.playbackState);
  const { tracks, onFileInputChange, playTrackFromLibrary, removeTrackFromLibrary } =
    useLocalLibrary();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const [, setOpenMenuTrackId] = useState<string | null>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (!sectionRef.current?.contains(target)) {
        setOpenMenuTrackId(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <section ref={sectionRef}>

      {/* Header */}
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-white">
            Library
          </h2>
          <p className="mt-0.5 text-xs text-zinc-600">
            {tracks.length === 0
              ? "No tracks imported"
              : `${tracks.length} track${tracks.length === 1 ? "" : "s"}`}
          </p>
        </div>

        <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900/80 px-3 py-1.5 text-xs font-medium text-zinc-400 transition-colors hover:border-zinc-700 hover:text-white">
          <IconAdd />
          Add songs
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.ogg,.m4a,.flac,.aac,.webm"
            multiple
            className="hidden"
            onChange={onFileInputChange}
          />
        </label>
      </div>

      {/* Column headers (only when tracks exist) */}
      {tracks.length > 0 && (
        <div className="mb-1 flex items-center gap-3 px-3">
          <span className="w-6" />
          <span className="flex-1 text-[10px] font-medium uppercase tracking-widest text-zinc-700">
            Title
          </span>
        </div>
      )}

      {/* Track list / empty state */}
      {tracks.length === 0 ? (
        <EmptyState onAdd={() => fileInputRef.current?.click()} />
      ) : (
        <ul className="space-y-px">
          {tracks.map((track, index) => (
            <TrackRow
              key={track.id}
              track={track}
              index={index}
              isCurrentTrack={currentTrack?.id === track.id}
              playbackState={playbackState}
              onPlay={(t) => void playTrackFromLibrary(t)}
              onRemove={(t) => void removeTrackFromLibrary(t)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
