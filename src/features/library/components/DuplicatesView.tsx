import { useMemo, useState } from "react";
import { useAppStore } from "../../../app/store/useAppStore";
import { useTranslation } from "../../../shared/i18n/useTranslation";
import { formatMsToClock } from "../../../shared/utils/format-time";
import { playerOrchestrator } from "../../../core/player/player-orchestrator";
import { findDuplicateGroups, type DuplicateGroup } from "../model/find-duplicates";
import type { Track } from "../../../shared/types/music";

interface DuplicatesViewProps {
  onToast: (msg: string) => void;
}

const fileName = (p?: string) => p?.split(/[\\/]/).pop() ?? "";

export function DuplicatesView({ onToast }: DuplicatesViewProps) {
  const t = useTranslation();
  const libraryTracks = useAppStore((s) => s.libraryTracks);
  const dismissedKeys = useAppStore((s) => s.dismissedDuplicateKeys);
  const favoriteTrackIds = useAppStore((s) => s.favoriteTrackIds);
  const playCounts = useAppStore((s) => s.playCounts);
  const playlists = useAppStore((s) => s.playlists);
  const dismissDuplicateGroup = useAppStore((s) => s.dismissDuplicateGroup);

  // groupKey + trackId waiting for the inline "delete N copies?" confirmation
  const [pendingKeep, setPendingKeep] = useState<{ groupKey: string; trackId: string } | null>(null);

  const groups = useMemo(
    () => findDuplicateGroups(libraryTracks, new Set(dismissedKeys)),
    [libraryTracks, dismissedKeys],
  );
  const favorites = useMemo(() => new Set(favoriteTrackIds), [favoriteTrackIds]);
  const playlistCount = (id: string) => playlists.filter((p) => p.trackIds.includes(id)).length;

  const keep = async (group: DuplicateGroup, keepId: string) => {
    setPendingKeep(null);
    const kept = group.tracks.find((tr) => tr.id === keepId);
    const others = group.tracks.filter((tr) => tr.id !== keepId);
    const store = useAppStore.getState();

    // Move favorites / plays / playlist entries to the kept copy first, so
    // deleting the others can't lose any of them.
    store.remapTrackIds(Object.fromEntries(others.map((o) => [o.id, keepId])), { dedupePlaylists: true });
    for (const o of others) await playerOrchestrator.removeTrackFromQueue(o.id);
    store.removeLibraryTracks(others.map((o) => o.id), { purge: true });
    for (const o of others) {
      if (o.localPath) window.libraryAPI.deleteFile(o.localPath).catch(() => {});
    }
    if (kept) onToast(t.duplicatesMerged(kept.title));
  };

  return (
    <section>
      <div className="mb-5">
        <h2 className="text-base font-semibold tracking-tight text-white">{t.duplicatesTitle}</h2>
        <p className="mt-1 max-w-2xl text-xs text-zinc-600">{t.duplicatesDesc}</p>
      </div>

      {groups.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-zinc-800 py-12 text-center">
          <p className="text-sm text-zinc-500">{t.duplicatesNone}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {groups.map((group) => (
            <div key={group.key} className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3">
              <ul className="space-y-1">
                {group.tracks.map((track) => (
                  <DuplicateRow
                    key={track.id}
                    track={track}
                    isFavorite={favorites.has(track.id)}
                    plays={playCounts[track.id] ?? 0}
                    playlists={playlistCount(track.id)}
                    confirming={pendingKeep?.groupKey === group.key && pendingKeep.trackId === track.id}
                    copiesToDelete={group.tracks.length - 1}
                    onKeep={() => setPendingKeep({ groupKey: group.key, trackId: track.id })}
                    onConfirm={() => void keep(group, track.id)}
                    onCancel={() => setPendingKeep(null)}
                  />
                ))}
              </ul>
              <div className="mt-2 flex justify-end">
                <button
                  onClick={() => dismissDuplicateGroup(group.key)}
                  className="rounded-lg border border-zinc-800 px-3 py-1.5 text-[11px] text-zinc-500 hover:border-zinc-600 hover:text-white transition-colors"
                >
                  {t.duplicatesNotDuplicates}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

interface DuplicateRowProps {
  track: Track;
  isFavorite: boolean;
  plays: number;
  playlists: number;
  confirming: boolean;
  copiesToDelete: number;
  onKeep: () => void;
  onConfirm: () => void;
  onCancel: () => void;
}

function DuplicateRow({ track, isFavorite, plays, playlists, confirming, copiesToDelete, onKeep, onConfirm, onCancel }: DuplicateRowProps) {
  const t = useTranslation();
  const meta = [
    track.durationMs > 0 ? formatMsToClock(track.durationMs) : null,
    plays > 0 ? t.playsCount(plays) : null,
    playlists > 0 ? t.inPlaylistsCount(playlists) : null,
  ].filter(Boolean).join(" · ");

  return (
    <li className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-zinc-800/60 transition-colors">
      <div className="h-9 w-9 shrink-0 overflow-hidden rounded-md bg-zinc-800">
        {track.artworkUrl && <img src={track.artworkUrl} alt="" className="h-full w-full object-cover" />}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm text-zinc-200">
          {isFavorite && <span className="mr-1 text-rose-400">♥</span>}
          {track.title}
        </p>
        <p className="truncate text-[11px] text-zinc-500">
          {track.artist || t.unknownArtist}{meta ? ` · ${meta}` : ""}
        </p>
        <p className="truncate text-[10px] text-zinc-700">{fileName(track.localPath)}</p>
      </div>
      {confirming ? (
        <div className="flex shrink-0 items-center gap-2">
          <span className="text-[11px] text-zinc-400">{t.duplicatesConfirm(copiesToDelete)}</span>
          <button
            onClick={onConfirm}
            className="rounded-lg bg-white px-3 py-1.5 text-[11px] font-semibold text-black hover:bg-zinc-200 transition-colors"
          >
            {t.duplicatesDelete}
          </button>
          <button
            onClick={onCancel}
            className="rounded-lg border border-zinc-800 px-3 py-1.5 text-[11px] text-zinc-500 hover:border-zinc-600 hover:text-white transition-colors"
          >
            {t.cancel}
          </button>
        </div>
      ) : (
        <button
          onClick={onKeep}
          className="shrink-0 rounded-lg border border-zinc-800 px-3 py-1.5 text-[11px] text-zinc-400 hover:border-zinc-600 hover:text-white transition-colors"
        >
          {t.duplicatesKeep}
        </button>
      )}
    </li>
  );
}
