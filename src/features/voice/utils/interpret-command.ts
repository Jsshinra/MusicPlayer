import type { Track, Playlist } from '../../../shared/types/music'

export type VoiceCommand =
  | { type: 'play-track'; track: Track }
  | { type: 'play-playlist'; playlist: Playlist }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'next' }
  | { type: 'previous' }
  | { type: 'volume-up' }
  | { type: 'volume-down' }

// ── Normalization ──────────────────────────────────────────────────────────────

const STOP_WORDS = new Set([
  // Spanish
  'el', 'la', 'los', 'las', 'de', 'del', 'al', 'a', 'en', 'con', 'por', 'un', 'una',
  'unos', 'unas', 'y', 'o', 'que', 'se', 'es', 'me', 'te', 'le', 'nos', 'lo', 'su',
  'mi', 'tu', 'si', 'ya', 'no', 'ni', 'mas', 'muy', 'bien', 'mal', 'como', 'cuando',
  // English
  'the', 'a', 'an', 'of', 'in', 'on', 'at', 'to', 'for', 'and', 'or', 'by', 'from',
  'with', 'is', 'it', 'its', 'be', 'as', 'my', 'me', 'we', 'he', 'she', 'they',
])

/** Lowercase, strip accents, remove punctuation & extra spaces. */
function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')   // remove accent marks
    .replace(/[^a-z0-9\s]/g, ' ')      // keep only letters/digits
    .replace(/\s+/g, ' ')
    .trim()
}

/** Non-trivial content words only (length > 1, not a stop word). */
function contentWords(s: string): string[] {
  return normalize(s)
    .split(' ')
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w))
}

// ── Scoring ────────────────────────────────────────────────────────────────────

/**
 * Returns a 0–1 confidence that `query` refers to `target`.
 *
 * Uses the **geometric mean** of:
 *   - titleCoverage:   fraction of target's content words found in query
 *   - queryPrecision:  fraction of query's content words that hit the target
 *
 * Both factors must be decent — a single shared word in a long transcript
 * produces low queryPrecision and won't reach the threshold.
 */
function score(query: string, target: string): number {
  const qWords = contentWords(query)
  const tWords = contentWords(target)
  if (tWords.length === 0 || qWords.length === 0) return 0

  const matched = tWords.filter((tw) =>
    qWords.some((qw) => qw === tw || qw.startsWith(tw) || tw.startsWith(qw)),
  )

  const titleCoverage  = matched.length / tWords.length
  const queryPrecision = matched.length / qWords.length

  return Math.sqrt(titleCoverage * queryPrecision)
}

function findBest<T>(
  query: string,
  items: T[],
  getText: (item: T) => string,
  threshold = 0.55,
): T | null {
  if (!query.trim() || items.length === 0) return null
  let best: T | null = null
  let bestScore = 0
  for (const item of items) {
    const s = score(query, getText(item))
    if (s > bestScore) { bestScore = s; best = item }
  }
  return bestScore >= threshold ? best : null
}

// ── Main interpreter ───────────────────────────────────────────────────────────

export function interpretCommand(
  rawTranscript: string,
  tracks: Track[],
  playlists: Playlist[],
): VoiceCommand | null {
  // Strip Whisper artifacts ("♪", "Subtítulos…", leading/trailing junk)
  const t = normalize(rawTranscript.replace(/[♪♫]/g, '').replace(/subtitulos?[^a-z]*/gi, ''))
  if (!t) return null

  // ── Playback controls ──────────────────────────────────────────────────────
  if (/\b(pause|pausa|pausar|stop|para|parar|detener)\b/.test(t))
    return { type: 'pause' }
  if (/\b(resume|reanuda|reanudar|continua|continuar|unpause)\b/.test(t))
    return { type: 'resume' }
  if (/\b(next|siguiente|skip|saltar|adelante|proxim[ao])\b/.test(t))
    return { type: 'next' }
  if (/\b(previous|anterior|atras|volver|back|retroceder)\b/.test(t))
    return { type: 'previous' }
  if (/\b(volume[\s-]?up|sube[\s-]?(?:el[\s-]?)?volumen|mas volumen)\b/.test(t))
    return { type: 'volume-up' }
  if (/\b(volume[\s-]?down|baja[\s-]?(?:el[\s-]?)?volumen|menos volumen)\b/.test(t))
    return { type: 'volume-down' }

  // ── Play playlist (requires explicit playlist keyword) ─────────────────────
  const plRe = /(?:play|reproducir|pon(?:er)?|tocar|abrir|abre|pone)\s+(?:(?:la\s+)?playlist|lista(?:\s+de\s+reproducci[oo]n)?)\s+(.+)/
  const plMatch = t.match(plRe)
  if (plMatch) {
    const pl = findBest(plMatch[1], playlists, (p) => p.name)
    if (pl) return { type: 'play-playlist', playlist: pl }
  }

  // ── Play track (requires explicit play verb) ───────────────────────────────
  const trackRe = /(?:play|reproducir|pon(?:er)?|tocar|escuchar|pone)\s+(?:(?:la\s+)?canci[oo]n\s+)?(.+)/
  const trackMatch = t.match(trackRe)
  if (trackMatch) {
    // Try to match the extracted name against title or "title artist"
    const nameQuery = trackMatch[1]
    const track =
      findBest(nameQuery, tracks, (tr) => tr.title) ??
      findBest(nameQuery, tracks, (tr) => `${tr.title} ${tr.artist}`, 0.45)
    if (track) return { type: 'play-track', track }
  }

  // No command matched — deliberately not falling back to "match anything"
  return null
}
