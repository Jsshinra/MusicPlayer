import { useEffect, useRef, useState } from "react";
import { useAppStore } from "../../../app/store/useAppStore";
import { useLocalLibrary } from "../hooks/useLocalLibrary";

export function LocalLibrarySection() {
  const currentTrack = useAppStore((state) => state.currentTrack);
  const playbackState = useAppStore((state) => state.playbackState);
  const { tracks, onFileInputChange, playTrackFromLibrary, removeTrackFromLibrary } =
    useLocalLibrary();
  const [openMenuTrackId, setOpenMenuTrackId] = useState<string | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) {
        return;
      }

      if (!sectionRef.current?.contains(target)) {
        setOpenMenuTrackId(null);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  return (
    <section ref={sectionRef} className="rounded-2xl border border-zinc-800 bg-zinc-900 p-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-white">Local Library</h2>
          <p className="mt-1 text-sm text-zinc-400">
            Import local audio files and click one to play.
          </p>
        </div>
        <label className="inline-flex cursor-pointer items-center rounded-lg bg-white px-4 py-2 text-sm font-semibold text-black transition-colors hover:bg-zinc-200">
          Add Songs
          <input
            type="file"
            accept="audio/*,.mp3,.wav,.ogg,.m4a,.flac,.aac,.webm"
            multiple
            className="hidden"
            onChange={onFileInputChange}
          />
        </label>
      </div>

      {tracks.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-700 bg-zinc-950 px-4 py-8 text-sm text-zinc-500">
          No songs imported yet.
        </div>
      ) : (
        <ul className="space-y-2.5">
          {tracks.map((track) => {
            const isCurrentTrack = currentTrack?.id === track.id;
            return (
              <li key={track.id}>
                <div className="relative flex items-center gap-2">
                  <button
                    type="button"
                    className="group flex w-full items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-3 text-left transition-colors hover:border-zinc-700 hover:bg-zinc-900"
                    onClick={() => {
                      void playTrackFromLibrary(track);
                    }}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-white">
                        {track.title}
                      </span>
                      <span className="block truncate text-xs text-zinc-500">{track.artist}</span>
                    </span>
                    {isCurrentTrack ? (
                      <span className="rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs font-medium text-zinc-200">
                        {playbackState === "playing" ? "Playing" : "Selected"}
                      </span>
                    ) : (
                      <span className="text-xs text-zinc-500 transition-colors group-hover:text-zinc-300">
                        Play
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm font-semibold text-zinc-300 transition-colors hover:border-zinc-700 hover:text-white"
                    onClick={() => {
                      setOpenMenuTrackId((current) =>
                        current === track.id ? null : track.id
                      );
                    }}
                    aria-label={`More actions for ${track.title}`}
                  >
                    ...
                  </button>

                  {openMenuTrackId === track.id ? (
                    <div className="absolute right-0 top-12 z-10 min-w-40 rounded-lg border border-zinc-800 bg-zinc-900 p-1 shadow-lg">
                      <button
                        type="button"
                        className="w-full rounded-md px-3 py-2 text-left text-xs font-medium text-red-300 transition-colors hover:bg-zinc-800"
                        onClick={() => {
                          setOpenMenuTrackId(null);
                          void removeTrackFromLibrary(track);
                        }}
                      >
                        Delete song
                      </button>
                    </div>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
