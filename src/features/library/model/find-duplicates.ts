import type { Track } from "../../../shared/types/music";

export interface DuplicateGroup {
  /** Sorted track IDs joined — stable identity used to dismiss a group. */
  key: string;
  tracks: Track[];
}

/** Two copies of the same song can differ this much in length (re-encodes, different uploads). */
const DURATION_TOLERANCE_MS = 2500;

const PROMO_WORDS =
  /\b(official|oficial|video|audio|lyrics?|letra|visualizer|hd|hq|4k|mv|vevo|clip|explicit|remaster(ed)?|version)\b/g;

function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")      // (Letra), [Official Video], (1)…
    .replace(/\s(ft|feat|featuring)\.?\s.*$/, " ") // drop featured artists
    .replace(PROMO_WORDS, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Every word of the title + artist, without dropping parentheses or "ft." parts. */
function looseWords(track: Track): Set<string> {
  const text = `${track.title} ${track.artist ?? ""}`
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ");
  return new Set(text.split(" ").filter(Boolean));
}

/**
 * Whether two tracks can be by the same artist. YouTube downloads often carry
 * the uploader as artist and the real one in the title ("Ed Sheeran - Save
 * Myself" by "deep blue sounds"), so it's enough that an artist word (3+
 * letters) of one appears anywhere in the other's title/artist.
 * Rejects e.g. "Photograph" by Ed Sheeran vs "Photograph" by Nickelback.
 */
function sameArtistLikely(a: Track, b: Track): boolean {
  const artistWords = (t: Track) => [...looseWords({ ...t, title: "" })].filter((w) => w.length >= 3);
  const aWords = artistWords(a);
  const bWords = artistWords(b);
  if (aWords.length === 0 || bWords.length === 0) return true; // unknown artist — can't tell
  const aAll = looseWords(a);
  const bAll = looseWords(b);
  return aWords.some((w) => bAll.has(w)) || bWords.some((w) => aAll.has(w));
}

/** Splits a cluster so every track shares a likely artist with someone in its sub-group. */
function splitByArtist(cluster: Track[]): Track[][] {
  const groups: Track[][] = [];
  for (const t of cluster) {
    const target = groups.find((g) => g.some((other) => sameArtistLikely(t, other)));
    if (target) target.push(t);
    else groups.push([t]);
  }
  return groups;
}

/**
 * Core title used for grouping. YouTube downloads usually look like
 * "Artist - Song (Letra)" with the uploader as artist, while a tagged copy is
 * just "Song" — so the part after the first " - " is what identifies the song.
 */
function coreTitle(track: Track): string {
  const dash = track.title.indexOf(" - ");
  const core = dash > 0 ? track.title.slice(dash + 3) : track.title;
  return normalize(core) || normalize(track.title);
}

/**
 * Groups tracks that look like the same song: same core title AND (both
 * durations known and within tolerance, or same normalized artist when a
 * duration is missing). Title alone isn't enough — "Intro" exists everywhere.
 */
export function findDuplicateGroups(tracks: Track[], dismissedKeys: ReadonlySet<string> = new Set()): DuplicateGroup[] {
  const byTitle = new Map<string, Track[]>();
  for (const t of tracks) {
    const key = coreTitle(t);
    if (!key) continue;
    const bucket = byTitle.get(key);
    if (bucket) bucket.push(t);
    else byTitle.set(key, [t]);
  }

  const groups: DuplicateGroup[] = [];
  for (const bucket of byTitle.values()) {
    if (bucket.length < 2) continue;

    // Cluster by duration: sorted, consecutive tracks within tolerance join the same cluster
    const withDuration = bucket.filter((t) => t.durationMs > 0).sort((a, b) => a.durationMs - b.durationMs);
    const clusters: Track[][] = [];
    for (const t of withDuration) {
      const last = clusters[clusters.length - 1];
      if (last && t.durationMs - last[last.length - 1].durationMs <= DURATION_TOLERANCE_MS) last.push(t);
      else clusters.push([t]);
    }

    // Unknown duration: only match on the same artist
    const byArtist = new Map<string, Track[]>();
    for (const t of bucket.filter((t) => !(t.durationMs > 0))) {
      const artist = normalize(t.artist ?? "");
      const list = byArtist.get(artist) ?? [];
      list.push(t);
      byArtist.set(artist, list);
    }
    for (const [artist, list] of byArtist) {
      const cluster = clusters.find((c) => c.some((t) => normalize(t.artist ?? "") === artist));
      if (cluster) cluster.push(...list);
      else clusters.push(list);
    }

    for (const cluster of clusters.flatMap(splitByArtist)) {
      if (cluster.length < 2) continue;
      const key = cluster.map((t) => t.id).sort().join("|");
      if (!dismissedKeys.has(key)) groups.push({ key, tracks: cluster });
    }
  }

  return groups.sort((a, b) => a.tracks[0].title.localeCompare(b.tracks[0].title));
}
