import { useMemo } from "react";
import { useAppStore } from "../../../app/store/useAppStore";
import { useLocalLibrary } from "../hooks/useLocalLibrary";
import { useTranslation } from "../../../shared/i18n/useTranslation";
import { TrackRow } from "./LocalLibrarySection";

function IconHeart() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M8 1.314C12.438-3.248 23.534 4.735 8 15-7.534 4.736 3.562-3.248 8 1.314z" />
    </svg>
  );
}

interface FavoritesSectionProps {
  onToast: (msg: string) => void;
}

export function FavoritesSection({ onToast }: FavoritesSectionProps) {
  const t = useTranslation();
  const libraryTracks = useAppStore((s) => s.libraryTracks);
  const favoriteTrackIds = useAppStore((s) => s.favoriteTrackIds);
  const currentTrack = useAppStore((s) => s.currentTrack);
  const playbackState = useAppStore((s) => s.playbackState);
  const uiDensity = useAppStore((s) => s.uiDensity);
  const showAlbumCovers = useAppStore((s) => s.showAlbumCovers);
  const appendToQueue = useAppStore((s) => s.appendToQueue);

  const { playTrackFromPool, removeTrackFromLibrary } = useLocalLibrary();

  // Preserve the order in which tracks were favorited.
  const favoriteTracks = useMemo(() => {
    const byId = new Map(libraryTracks.map((tr) => [tr.id, tr]));
    return favoriteTrackIds
      .map((id) => byId.get(id))
      .filter((tr): tr is NonNullable<typeof tr> => Boolean(tr));
  }, [libraryTracks, favoriteTrackIds]);

  if (favoriteTracks.length === 0) {
    return (
      <section>
        <div className="mb-5 flex items-center gap-2">
          <span className="text-rose-400">
            <IconHeart />
          </span>
          <h2 className="text-base font-semibold tracking-tight text-white">{t.favoritesTitle}</h2>
        </div>
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-zinc-800 py-12 text-center">
          <p className="text-sm text-zinc-500">{t.noFavoritesYet}</p>
          <p className="mt-1 text-xs text-zinc-700">{t.favoritesWillAppearHere}</p>
        </div>
      </section>
    );
  }

  return (
    <section>
      {/* Header */}
      <div className="mb-5 flex items-center gap-2">
        <span className="text-rose-400">
          <IconHeart />
        </span>
        <div>
          <h2 className="text-base font-semibold tracking-tight text-white">{t.favoritesTitle}</h2>
          <p className="mt-0.5 text-xs text-zinc-600">{t.trackCount(favoriteTracks.length)}</p>
        </div>
      </div>

      {/* List */}
      <ul className="space-y-px">
        {favoriteTracks.map((track, index) => (
          <TrackRow
            key={track.id}
            track={track}
            index={index}
            isCurrentTrack={currentTrack?.id === track.id}
            playbackState={playbackState}
            compact={uiDensity === "compact"}
            showCovers={showAlbumCovers}
            unknownArtist={t.unknownArtist}
            onPlay={(tr) => void playTrackFromPool(tr, favoriteTracks)}
            onRemove={(tr) => { void removeTrackFromLibrary(tr); onToast(t.removedFromLibrary(tr.title)); }}
            onAddToQueue={(tr) => { appendToQueue(tr); onToast(t.addedToQueue(tr.title)); }}
            onToast={onToast}
          />
        ))}
      </ul>
    </section>
  );
}
