import type { Playlist } from "../../shared/types/music";
import { SYNC_PROTOCOL_VERSION, type FavoriteState, type SyncPlaylist, type SyncRequest } from "./sync-protocol";

/** The desktop store slices the sync touches. */
export interface LocalSyncState {
  favoriteTrackIds: string[];
  favoriteUpdatedAt: Record<string, number>;
  playlists: Playlist[];
  deletedPlaylists: Record<string, number>;
  playCounts: Record<string, number>;
  lastPlayedAt: Record<string, number>;
}

/** A single sync can't plausibly add more plays than this to one track. */
const MAX_DELTA = 10_000;

const stamp = (p: { createdAt: number; updatedAt?: number }) => p.updatedAt ?? p.createdAt ?? 0;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Drops malformed entries — the payload comes from the network. */
export function sanitizeSyncRequest(raw: unknown): SyncRequest | null {
  if (!isRecord(raw)) return null;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);

  const favorites: Record<string, FavoriteState> = {};
  if (isRecord(raw.favorites)) {
    for (const [id, f] of Object.entries(raw.favorites)) {
      if (isRecord(f) && typeof f.fav === "boolean" && num(f.at) !== null) favorites[id] = { fav: f.fav, at: f.at as number };
    }
  }

  const playlists: SyncPlaylist[] = [];
  if (Array.isArray(raw.playlists)) {
    for (const p of raw.playlists) {
      if (!isRecord(p) || typeof p.id !== "string" || typeof p.name !== "string" || !Array.isArray(p.trackIds)) continue;
      playlists.push({
        id: p.id,
        name: p.name.slice(0, 200),
        trackIds: p.trackIds.filter((t): t is string => typeof t === "string"),
        createdAt: num(p.createdAt) ?? 0,
        updatedAt: num(p.updatedAt) ?? num(p.createdAt) ?? 0,
      });
    }
  }

  const numberMap = (v: unknown, max = Infinity) => {
    const out: Record<string, number> = {};
    if (isRecord(v)) for (const [k, n] of Object.entries(v)) { const x = num(n); if (x !== null) out[k] = Math.min(x, max); }
    return out;
  };

  return {
    version: num(raw.version) ?? 0,
    favorites,
    playlists,
    deletedPlaylists: numberMap(raw.deletedPlaylists),
    playCountDeltas: numberMap(raw.playCountDeltas, MAX_DELTA),
    lastPlayedAt: numberMap(raw.lastPlayedAt),
  };
}

export function localFavoriteStates(local: Pick<LocalSyncState, "favoriteTrackIds" | "favoriteUpdatedAt">): Record<string, FavoriteState> {
  const states: Record<string, FavoriteState> = {};
  for (const [id, at] of Object.entries(local.favoriteUpdatedAt)) states[id] = { fav: false, at };
  for (const id of local.favoriteTrackIds) states[id] = { fav: true, at: local.favoriteUpdatedAt[id] ?? 0 };
  return states;
}

/** Merges the phone's state into the desktop's. Pure — the caller writes the result to the store. */
export function mergeSync(local: LocalSyncState, incoming: SyncRequest): LocalSyncState {
  // ── Favorites: latest change per track wins (tie → keep desktop) ──
  const localFavs = localFavoriteStates(local);
  const mergedFavs: Record<string, FavoriteState> = { ...localFavs };
  for (const [id, remote] of Object.entries(incoming.favorites)) {
    const mine = localFavs[id];
    if (!mine || remote.at > mine.at) mergedFavs[id] = remote;
  }
  const stillFav = local.favoriteTrackIds.filter((id) => mergedFavs[id]?.fav);
  const newlyFav = Object.entries(mergedFavs)
    .filter(([id, f]) => f.fav && !local.favoriteTrackIds.includes(id))
    .sort((a, b) => a[1].at - b[1].at)
    .map(([id]) => id);
  const favoriteUpdatedAt: Record<string, number> = {};
  for (const [id, f] of Object.entries(mergedFavs)) if (f.at > 0 || !f.fav) favoriteUpdatedAt[id] = f.at;

  // ── Playlists: latest version wins, a newer tombstone deletes ──
  const deletedPlaylists = { ...local.deletedPlaylists };
  for (const [id, at] of Object.entries(incoming.deletedPlaylists)) {
    deletedPlaylists[id] = Math.max(deletedPlaylists[id] ?? 0, at);
  }
  const remoteById = new Map(incoming.playlists.map((p) => [p.id, p]));
  const isDeleted = (id: string, latest: number) => (deletedPlaylists[id] ?? -1) >= latest;

  const playlists: Playlist[] = [];
  for (const mine of local.playlists) {
    const remote = remoteById.get(mine.id);
    remoteById.delete(mine.id);
    const latest = Math.max(stamp(mine), remote ? stamp(remote) : 0);
    if (isDeleted(mine.id, latest)) continue;
    if (remote && stamp(remote) > stamp(mine)) {
      // Phone's edit is newer. Covers aren't synced from the phone — keep ours.
      playlists.push({ ...mine, name: remote.name, trackIds: remote.trackIds, updatedAt: remote.updatedAt });
    } else {
      playlists.push(mine);
    }
  }
  // Created on the phone
  for (const remote of remoteById.values()) {
    if (isDeleted(remote.id, stamp(remote))) continue;
    playlists.push({
      id: remote.id,
      name: remote.name,
      trackIds: remote.trackIds,
      createdAt: remote.createdAt || remote.updatedAt,
      updatedAt: remote.updatedAt,
    });
  }

  // ── Play counts: add the phone's new plays ──
  const playCounts = { ...local.playCounts };
  for (const [id, delta] of Object.entries(incoming.playCountDeltas)) {
    if (delta > 0) playCounts[id] = (playCounts[id] ?? 0) + Math.floor(delta);
  }
  const lastPlayedAt = { ...local.lastPlayedAt };
  for (const [id, at] of Object.entries(incoming.lastPlayedAt)) {
    if (at > (lastPlayedAt[id] ?? 0)) lastPlayedAt[id] = at;
  }

  return {
    favoriteTrackIds: [...stillFav, ...newlyFav],
    favoriteUpdatedAt,
    playlists,
    deletedPlaylists,
    playCounts,
    lastPlayedAt,
  };
}

/** The merged state, shaped for the phone. coverPath stays — main turns it into hasCover. */
export function buildSyncResponse(state: LocalSyncState) {
  return {
    version: SYNC_PROTOCOL_VERSION,
    favorites: localFavoriteStates(state),
    playlists: state.playlists.map((p) => ({
      id: p.id,
      name: p.name,
      trackIds: p.trackIds,
      createdAt: p.createdAt,
      updatedAt: stamp(p),
      coverPath: p.coverPath,
    })),
    deletedPlaylists: state.deletedPlaylists,
    playCounts: state.playCounts,
    lastPlayedAt: state.lastPlayedAt,
  };
}
