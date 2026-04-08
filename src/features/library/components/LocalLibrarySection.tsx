import { useAppStore } from "../../../app/store/useAppStore";
import { useLocalLibrary } from "../hooks/useLocalLibrary";

export function LocalLibrarySection() {
  const currentTrack = useAppStore((state) => state.currentTrack);
  const playbackState = useAppStore((state) => state.playbackState);
  const { tracks, onFileInputChange, playTrackFromLibrary } = useLocalLibrary();

  return (
    <section className="rounded-xl border border-neutral-800 bg-neutral-900/70 p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-white">Local Library</h2>
          <p className="text-sm text-neutral-400">
            Import local audio files and click one to play.
          </p>
        </div>
        <label className="inline-flex cursor-pointer items-center rounded-md bg-emerald-500 px-4 py-2 text-sm font-medium text-black transition-colors hover:bg-emerald-400">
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
        <div className="rounded-md border border-dashed border-neutral-700 px-4 py-6 text-sm text-neutral-400">
          No songs imported yet.
        </div>
      ) : (
        <ul className="space-y-2">
          {tracks.map((track) => {
            const isCurrentTrack = currentTrack?.id === track.id;
            return (
              <li key={track.id}>
                <button
                  type="button"
                  className="flex w-full items-center justify-between rounded-md border border-neutral-800 bg-neutral-950/70 px-4 py-3 text-left transition-colors hover:border-emerald-500/50 hover:bg-neutral-800"
                  onClick={() => {
                    void playTrackFromLibrary(track);
                  }}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-white">
                      {track.title}
                    </span>
                    <span className="block truncate text-xs text-neutral-400">
                      {track.artist}
                    </span>
                  </span>
                  {isCurrentTrack ? (
                    <span className="text-xs font-medium text-emerald-400">
                      {playbackState === "playing" ? "Playing" : "Selected"}
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
