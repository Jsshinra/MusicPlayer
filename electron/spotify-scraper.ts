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

// ── Embed page scraping ────────────────────────────────────────────────────
// Spotify's public embed page (the same URL used for iframe embeds in blogs)
// contains the full track list as embedded JSON — no authentication required.
// We parse __NEXT_DATA__ from the HTML and pull title/artist per track.

export async function scrapeSpotifyPlaylist(url: string): Promise<SpotifyPlaylist> {
  const match = url.match(/open\.spotify\.com\/playlist\/([a-zA-Z0-9]+)/)
  if (!match) throw new Error('Invalid Spotify playlist URL')

  const playlistId = match[1]
  const embedUrl = `https://open.spotify.com/embed/playlist/${playlistId}`

  const res = await fetch(embedUrl, {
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

  const html = await res.text()

  const nextDataMatch = html.match(
    /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/,
  )
  if (!nextDataMatch) throw new Error('Could not find playlist data on Spotify page.')

  let parsed: unknown
  try {
    parsed = JSON.parse(nextDataMatch[1])
  } catch {
    throw new Error('Failed to parse Spotify page data.')
  }

  const { name, tracks } = extractPlaylist(parsed)

  if (tracks.length === 0) {
    throw new Error('No tracks found. The playlist may be empty or private.')
  }

  return { name, tracks }
}

// ── Extraction ─────────────────────────────────────────────────────────────
// Spotify's Next.js payload shape changes occasionally, so we walk the tree
// looking for objects with a trackList/tracks array of {title,subtitle} items.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractPlaylist(root: any): { name: string; tracks: SpotifyTrack[] } {
  let name = 'Spotify Playlist'
  const tracks: SpotifyTrack[] = []

  const visit = (node: unknown): void => {
    if (!node || typeof node !== 'object') return
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const n = node as any

    // Entity blocks look like: { name, trackList: [...] } or { title, trackList: [...] }
    if (Array.isArray(n.trackList)) {
      if (typeof n.name === 'string') name = n.name
      else if (typeof n.title === 'string') name = n.title

      for (const t of n.trackList) {
        if (!t) continue
        const title: string =
          (typeof t.title === 'string' && t.title) ||
          (typeof t.name === 'string' && t.name) ||
          ''
        let artist = ''
        if (typeof t.subtitle === 'string') artist = t.subtitle
        else if (Array.isArray(t.artists) && t.artists[0]?.name) artist = t.artists[0].name
        if (title) tracks.push({ title, artist })
      }
      return
    }

    if (Array.isArray(n)) {
      for (const v of n) visit(v)
    } else {
      for (const k of Object.keys(n)) visit(n[k])
    }
  }

  visit(root)
  return { name, tracks }
}
