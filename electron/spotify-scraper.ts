export interface SpotifyTrack {
  title: string
  artist: string
}

export interface SpotifyPlaylist {
  name: string
  tracks: SpotifyTrack[]
}

const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

// ── Embed page (token + fallback tracklist) ────────────────────────────────

async function fetchEmbedPage(playlistId: string): Promise<string> {
  const res = await fetch(`https://open.spotify.com/embed/playlist/${playlistId}`, {
    headers: {
      'User-Agent': CHROME_UA,
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  })
  if (!res.ok) {
    if (res.status === 404) throw new Error('Playlist not found or is private.')
    throw new Error(`Spotify returned ${res.status}`)
  }
  return res.text()
}

function extractToken(html: string): string | null {
  const match = html.match(/"accessToken"\s*:\s*"([^"]+)"/)
  return match ? match[1] : null
}

function extractNextData(html: string): unknown | null {
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)
  if (!m) return null
  try { return JSON.parse(m[1]) } catch { return null }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractEmbedTracks(root: any): { name: string; tracks: SpotifyTrack[] } {
  let name = 'Spotify Playlist'
  const tracks: SpotifyTrack[] = []

  const visit = (node: unknown): void => {
    if (!node || typeof node !== 'object') return
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const n = node as any
    if (Array.isArray(n.trackList)) {
      if (typeof n.name === 'string') name = n.name
      else if (typeof n.title === 'string') name = n.title
      for (const t of n.trackList) {
        if (!t) continue
        const title: string =
          (typeof t.title === 'string' && t.title) ||
          (typeof t.name === 'string' && t.name) || ''
        let artist = ''
        if (typeof t.subtitle === 'string') artist = t.subtitle
        else if (Array.isArray(t.artists) && t.artists[0]?.name) artist = t.artists[0].name
        if (title) tracks.push({ title, artist })
      }
      return
    }
    if (Array.isArray(n)) { for (const v of n) visit(v) }
    else { for (const k of Object.keys(n)) visit(n[k]) }
  }
  visit(root)
  return { name, tracks }
}

// ── Dynamic SHA extraction ─────────────────────────────────────────────────
// Spotify rotates the GraphQL persisted-query hashes with every web deploy.
// Rather than hardcoding one (which breaks the minute they ship a new build),
// we fetch the main web player page, find its JS bundle URLs, and grep for
// the fetchPlaylist sha256Hash inside them.

let cachedHash: { hash: string; at: number } | null = null
const HASH_TTL_MS = 6 * 60 * 60 * 1000 // 6h

async function discoverFetchPlaylistHash(): Promise<string | null> {
  if (cachedHash && Date.now() - cachedHash.at < HASH_TTL_MS) return cachedHash.hash

  const pageRes = await fetch('https://open.spotify.com/', {
    headers: { 'User-Agent': CHROME_UA, 'Accept': 'text/html' },
  })
  if (!pageRes.ok) return null
  const pageHtml = await pageRes.text()

  // Bundles live at https://open.spotifycdn.com/cdn/build/web-player/...js
  const bundleUrls = Array.from(
    pageHtml.matchAll(/https:\/\/open\.spotifycdn\.com\/[^"'\s]+?\.js/g),
    (m) => m[0],
  )
  // De-duplicate
  const unique = Array.from(new Set(bundleUrls))

  for (const bundleUrl of unique) {
    try {
      const bRes = await fetch(bundleUrl, { headers: { 'User-Agent': CHROME_UA } })
      if (!bRes.ok) continue
      const src = await bRes.text()
      // Minified: "fetchPlaylist",<something>,"<sha>"  — grab nearest 64-hex after fetchPlaylist
      const idx = src.indexOf('fetchPlaylist')
      if (idx === -1) continue
      const window = src.slice(idx, idx + 2000)
      const hashMatch = window.match(/["']([a-f0-9]{64})["']/)
      if (hashMatch) {
        cachedHash = { hash: hashMatch[1], at: Date.now() }
        console.log(`[spotify] discovered fetchPlaylist hash: ${hashMatch[1]}`)
        return hashMatch[1]
      }
    } catch {
      // try next bundle
    }
  }
  return null
}

// ── GraphQL pagination via pathfinder ──────────────────────────────────────

async function fetchPlaylistPageGraphQL(
  playlistId: string,
  token: string,
  sha: string,
  offset: number,
  limit: number,
): Promise<{ items: SpotifyTrack[]; total: number; name: string } | null> {
  const variables = {
    uri: `spotify:playlist:${playlistId}`,
    offset,
    limit,
    enableWatchFeedEntrypoint: false,
  }
  const extensions = { persistedQuery: { version: 1, sha256Hash: sha } }
  const url =
    'https://api-partner.spotify.com/pathfinder/v1/query' +
    `?operationName=fetchPlaylist` +
    `&variables=${encodeURIComponent(JSON.stringify(variables))}` +
    `&extensions=${encodeURIComponent(JSON.stringify(extensions))}`

  const res = await fetch(url, {
    headers: {
      'Authorization': `Bearer ${token}`,
      'User-Agent': CHROME_UA,
      'Accept': 'application/json',
      'app-platform': 'WebPlayer',
      'content-type': 'application/json;charset=UTF-8',
      'Origin': 'https://open.spotify.com',
      'Referer': 'https://open.spotify.com/',
    },
  })
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    console.warn(`[spotify] pathfinder returned ${res.status} at offset ${offset}: ${body.slice(0, 300)}`)
    return null
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const data = (await res.json()) as any
  const playlistV2 = data?.data?.playlistV2
  if (!playlistV2 || typeof playlistV2 !== 'object') return null

  const name: string = typeof playlistV2.name === 'string' ? playlistV2.name : 'Spotify Playlist'
  const content = playlistV2.content
  const total: number = typeof content?.totalCount === 'number' ? content.totalCount : 0
  const items: SpotifyTrack[] = []
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rawItems: any[] = Array.isArray(content?.items) ? content.items : []
  for (const entry of rawItems) {
    const track = entry?.itemV2?.data ?? entry?.item?.data
    if (!track) continue
    const title: string = typeof track.name === 'string' ? track.name : ''
    let artist = ''
    const artistItems = track.artists?.items
    if (Array.isArray(artistItems) && artistItems[0]?.profile?.name) {
      artist = artistItems[0].profile.name
    }
    if (title) items.push({ title, artist })
  }
  return { items, total, name }
}

// ── Public entrypoint ──────────────────────────────────────────────────────

export async function scrapeSpotifyPlaylist(url: string): Promise<SpotifyPlaylist> {
  const match = url.match(/open\.spotify\.com\/playlist\/([a-zA-Z0-9]+)/)
  if (!match) throw new Error('Invalid Spotify playlist URL')
  const playlistId = match[1]

  const html = await fetchEmbedPage(playlistId)
  const token = extractToken(html)

  if (token) {
    try {
      const sha = await discoverFetchPlaylistHash()
      if (sha) {
        const PAGE_SIZE = 100
        const first = await fetchPlaylistPageGraphQL(playlistId, token, sha, 0, PAGE_SIZE)
        if (first && first.items.length > 0) {
          const tracks = [...first.items]
          let offset = tracks.length
          while (offset < first.total) {
            await sleep(250)
            const page = await fetchPlaylistPageGraphQL(playlistId, token, sha, offset, PAGE_SIZE)
            if (!page || page.items.length === 0) break
            tracks.push(...page.items)
            offset += page.items.length
          }
          console.log(`[spotify] fetched ${tracks.length}/${first.total} tracks via GraphQL`)
          if (tracks.length > 0) return { name: first.name, tracks }
        } else {
          console.warn('[spotify] GraphQL first page empty or null — falling back to embed')
        }
      } else {
        console.warn('[spotify] could not discover fetchPlaylist hash — falling back to embed')
      }
    } catch (err) {
      console.warn('[spotify] GraphQL attempt failed:', err)
    }
  }

  // Fallback: parse tracklist embedded in the page (capped at ~100)
  const nextData = extractNextData(html)
  if (!nextData) throw new Error('Could not find playlist data on Spotify page.')
  const { name, tracks } = extractEmbedTracks(nextData)
  if (tracks.length === 0) {
    throw new Error('No tracks found. The playlist may be empty or private.')
  }
  console.log(`[spotify] using embed fallback — got ${tracks.length} tracks (capped)`)
  return { name, tracks }
}
