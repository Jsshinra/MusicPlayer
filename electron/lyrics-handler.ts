import { app } from 'electron'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Lyrics from LRCLIB (https://lrclib.net) — free, no API key, returns
 * time-synced LRC when available. Results (including "not found") are cached
 * on disk so reopening the Now Playing panel never re-queries.
 */

export interface LyricsRequest {
  title: string
  artist: string
  album?: string
  durationMs: number
}

export interface LyricsResult {
  /** LRC text ("[mm:ss.xx] line"), when LRCLIB has a synced version. */
  synced: string | null
  plain: string | null
  instrumental: boolean
}

interface LrclibRecord {
  trackName: string
  artistName: string
  duration: number
  instrumental: boolean
  plainLyrics: string | null
  syncedLyrics: string | null
}

interface CacheEntry {
  savedAt: number
  result: LyricsResult | null
}

const API = 'https://lrclib.net/api'
const REQUEST_TIMEOUT_MS = 8000
/** "Not found" is retried after this long — LRCLIB is community-maintained and grows. */
const NOT_FOUND_TTL_MS = 3 * 24 * 60 * 60 * 1000
/** Max length difference (s) for a search result to count as the same recording. */
const DURATION_TOLERANCE_S = 4

const cacheDir = () => join(app.getPath('userData'), 'lyrics-cache')

function cachePath(req: LyricsRequest): string {
  const key = `${req.artist}|${req.title}|${Math.round(req.durationMs / 1000)}`
  return join(cacheDir(), `${createHash('sha1').update(key).digest('hex')}.json`)
}

function readCache(req: LyricsRequest): CacheEntry | null {
  try {
    const entry = JSON.parse(readFileSync(cachePath(req), 'utf8')) as CacheEntry
    if (entry.result === null && Date.now() - entry.savedAt > NOT_FOUND_TTL_MS) return null
    return entry
  } catch {
    return null
  }
}

function writeCache(req: LyricsRequest, result: LyricsResult | null): void {
  try {
    mkdirSync(cacheDir(), { recursive: true })
    writeFileSync(cachePath(req), JSON.stringify({ savedAt: Date.now(), result } satisfies CacheEntry), 'utf8')
  } catch (err) {
    console.warn('[lyrics] cache write failed:', err)
  }
}

/** Strips YouTube noise: "(Letra)", "[Official Video]", "ft. X"… */
function cleanTitle(title: string): string {
  return title
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/\s(ft|feat|featuring)\.?\s.*$/i, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

/**
 * (track, artist) pairs to try, best first. Downloads are often
 * "Artist - Song" with the uploader as artist, so that split goes first.
 */
function candidates(req: LyricsRequest): Array<{ track: string; artist: string }> {
  const list: Array<{ track: string; artist: string }> = []
  const dash = req.title.indexOf(' - ')
  if (dash > 0) {
    list.push({ artist: req.title.slice(0, dash).trim(), track: cleanTitle(req.title.slice(dash + 3)) })
  }
  list.push({ artist: req.artist, track: cleanTitle(req.title) })
  return list.filter((c) => c.track && c.artist)
}

const userAgent = () => `Lumen/${app.getVersion()} (https://lumenmusic.onrender.com/)`

/** null = not found; throws on network errors so they aren't cached as "not found". */
async function request<T>(path: string, params: Record<string, string>): Promise<T | null> {
  const res = await fetch(`${API}${path}?${new URLSearchParams(params)}`, {
    headers: { 'User-Agent': userAgent() },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`LRCLIB HTTP ${res.status}`)
  return (await res.json()) as T
}

function toResult(r: LrclibRecord): LyricsResult | null {
  if (!r.syncedLyrics && !r.plainLyrics && !r.instrumental) return null
  return { synced: r.syncedLyrics || null, plain: r.plainLyrics || null, instrumental: r.instrumental }
}

/** Best search hit: duration must match when we know it; synced lyrics preferred. */
function pick(records: LrclibRecord[], durationS: number): LrclibRecord | null {
  const matching = durationS > 0
    ? records.filter((r) => Math.abs(r.duration - durationS) <= DURATION_TOLERANCE_S)
    : records
  return matching.find((r) => r.syncedLyrics) ?? matching.find((r) => r.plainLyrics) ?? null
}

export async function getLyrics(req: LyricsRequest): Promise<LyricsResult | null> {
  const cached = readCache(req)
  if (cached) return cached.result

  const durationS = Math.round(req.durationMs / 1000)
  let result: LyricsResult | null = null

  for (const c of candidates(req)) {
    // Exact lookup first (cheap, precise), then a fuzzy search on the same pair
    if (durationS > 0) {
      const exact = await request<LrclibRecord>('/get', {
        track_name: c.track,
        artist_name: c.artist,
        duration: String(durationS),
      })
      result = exact ? toResult(exact) : null
      if (result) break
    }
    const found = await request<LrclibRecord[]>('/search', { track_name: c.track, artist_name: c.artist })
    const best = found ? pick(found, durationS) : null
    result = best ? toResult(best) : null
    if (result) break
  }

  if (!result) {
    // Last resort: free-text search with the raw title
    const found = await request<LrclibRecord[]>('/search', { q: `${req.artist} ${cleanTitle(req.title)}` })
    const best = found ? pick(found, durationS) : null
    result = best ? toResult(best) : null
  }

  writeCache(req, result)
  return result
}
