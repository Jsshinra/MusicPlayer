import type { Track } from "../../shared/types/music";

export type SmartPlaylistId = "most-played" | "recently-added" | "forgotten";

export const SMART_PLAYLIST_IDS: SmartPlaylistId[] = ["most-played", "recently-added", "forgotten"];

const LIMIT = 50;
/** A track counts as "forgotten" when it hasn't started playing in this long. */
export const FORGOTTEN_AFTER_MS = 30 * 24 * 60 * 60 * 1000;

export interface SmartPlaylistInput {
  tracks: Track[];
  playCounts: Record<string, number>;
  trackAddedAt: Record<string, number>;
  lastPlayedAt: Record<string, number>;
  now?: number;
}

/** Computes the tracks of a smart playlist. Pure — derived entirely from the store. */
export function buildSmartPlaylist(id: SmartPlaylistId, input: SmartPlaylistInput): Track[] {
  const { tracks, playCounts, trackAddedAt, lastPlayedAt, now = Date.now() } = input;
  const plays = (t: Track) => playCounts[t.id] ?? 0;

  switch (id) {
    case "most-played":
      return tracks
        .filter((t) => plays(t) > 0)
        .sort((a, b) => plays(b) - plays(a) || a.title.localeCompare(b.title))
        .slice(0, LIMIT);

    case "recently-added":
      return tracks
        .filter((t) => trackAddedAt[t.id] !== undefined)
        .sort((a, b) => trackAddedAt[b.id] - trackAddedAt[a.id])
        .slice(0, LIMIT);

    case "forgotten": {
      // Songs you did listen to (play count > 0) but not lately — most loved first.
      // Tracks played before lastPlayedAt existed have no timestamp and count as forgotten.
      const cutoff = now - FORGOTTEN_AFTER_MS;
      return tracks
        .filter((t) => plays(t) > 0 && (lastPlayedAt[t.id] ?? 0) < cutoff)
        .sort((a, b) => plays(b) - plays(a) || (lastPlayedAt[a.id] ?? 0) - (lastPlayedAt[b.id] ?? 0))
        .slice(0, LIMIT);
    }
  }
}
