import { useMemo } from "react";
import { useAppStore } from "../../../app/store/useAppStore";
import { useLocalLibrary } from "../../library/hooks/useLocalLibrary";
import { useTranslation } from "../../../shared/i18n/useTranslation";
import { TrackRow } from "../../library/components/LocalLibrarySection";
import { buildSmartPlaylist, type SmartPlaylistId } from "../smart-playlists";

function IconSpark() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M8 0l1.9 5.1L15 7l-5.1 1.9L8 14l-1.9-5.1L1 7l5.1-1.9L8 0z" />
    </svg>
  );
}

interface SmartPlaylistViewProps {
  id: SmartPlaylistId;
  onToast: (msg: string) => void;
}

export function SmartPlaylistView({ id, onToast }: SmartPlaylistViewProps) {
  const t = useTranslation();
  const libraryTracks = useAppStore((s) => s.libraryTracks);
  const playCounts = useAppStore((s) => s.playCounts);
  const trackAddedAt = useAppStore((s) => s.trackAddedAt);
  const lastPlayedAt = useAppStore((s) => s.lastPlayedAt);
  const currentTrack = useAppStore((s) => s.currentTrack);
  const playbackState = useAppStore((s) => s.playbackState);
  const uiDensity = useAppStore((s) => s.uiDensity);
  const showAlbumCovers = useAppStore((s) => s.showAlbumCovers);
  const appendToQueue = useAppStore((s) => s.appendToQueue);

  const { playTrackFromPool, removeTrackFromLibrary } = useLocalLibrary();

  const tracks = useMemo(
    () => buildSmartPlaylist(id, { tracks: libraryTracks, playCounts, trackAddedAt, lastPlayedAt }),
    [id, libraryTracks, playCounts, trackAddedAt, lastPlayedAt],
  );

  const { title, description } = {
    "most-played": { title: t.smartMostPlayed, description: t.smartMostPlayedDesc },
    "recently-added": { title: t.smartRecentlyAdded, description: t.smartRecentlyAddedDesc },
    forgotten: { title: t.smartForgotten, description: t.smartForgottenDesc },
  }[id];

  return (
    <section>
      {/* Header */}
      <div className="mb-5 flex items-start justify-between gap-4">
        <div className="flex items-start gap-2">
          <span className="mt-0.5" style={{ color: "var(--accent)" }}>
            <IconSpark />
          </span>
          <div>
            <h2 className="text-base font-semibold tracking-tight text-white">{title}</h2>
            <p className="mt-0.5 text-xs text-zinc-600">
              {description} · {t.trackCount(tracks.length)}
            </p>
          </div>
        </div>
        <button
          onClick={() => tracks[0] && void playTrackFromPool(tracks[0], tracks)}
          disabled={tracks.length === 0}
          className="flex shrink-0 items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-zinc-200 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          <svg width="10" height="10" viewBox="0 0 16 16" fill="currentColor">
            <path d="M3 2.5l11 5.5-11 5.5V2.5z" />
          </svg>
          {t.playAll}
        </button>
      </div>

      {tracks.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-zinc-800 py-12 text-center">
          <p className="text-sm text-zinc-500">{t.smartEmpty}</p>
        </div>
      ) : (
        <ul className="space-y-px">
          {tracks.map((track, index) => (
            <TrackRow
              key={track.id}
              track={track}
              index={index}
              isCurrentTrack={currentTrack?.id === track.id}
              playbackState={playbackState}
              compact={uiDensity === "compact"}
              showCovers={showAlbumCovers}
              unknownArtist={t.unknownArtist}
              onPlay={(tr) => void playTrackFromPool(tr, tracks)}
              onRemove={(tr) => { void removeTrackFromLibrary(tr); onToast(t.removedFromLibrary(tr.title)); }}
              onAddToQueue={(tr) => { appendToQueue(tr); onToast(t.addedToQueue(tr.title)); }}
              onToast={onToast}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
