import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { createReadStream, existsSync, statSync, readFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { networkInterfaces } from 'node:os'
import crypto from 'node:crypto'
import { app } from 'electron'

/**
 * Tiny HTTP server that exposes the user's library over the LAN so the
 * companion mobile app can pull tracks across WiFi without a cloud round-trip.
 *
 * Auth model is intentionally simple: a single random token, generated each
 * time the server starts, is required on every request. The token is shown to
 * the user via QR code so they pair the two devices physically. We bind to
 * 0.0.0.0 so any LAN client can reach us, but the firewall + the token keep
 * the surface area narrow.
 *
 * No external HTTP framework — node:http is enough for four endpoints and
 * keeps the Electron bundle from growing.
 */

interface LibraryTrack {
  id: string
  source: string
  title: string
  artist?: string
  album?: string
  durationMs?: number
  localPath?: string
  artworkUrl?: string
  uri?: string
}

interface Playlist {
  id: string
  name: string
  trackIds: string[]
  coverPath?: string
  createdAt?: number
}

export interface ShareManifest {
  version: number
  serverName: string
  generatedAt: number
  tracks: Array<{
    id: string
    title: string
    artist: string
    album?: string
    durationMs: number
    sizeBytes: number
    hasArtwork: boolean
  }>
  playlists: Array<{
    id: string
    name: string
    trackIds: string[]
    createdAt?: number
    hasCover: boolean
  }>
}

export interface ShareSession {
  port: number
  token: string
  startedAt: number
  /** Best-guess LAN IPv4 address. May be null if the machine has no usable interface. */
  host: string | null
}

let server: Server | null = null
let session: ShareSession | null = null

// Auto-shutdown if no authenticated request arrives for this long. Mitigates
// the risk of leaving an open token-protected port if the user closes the
// modal and forgets about it.
const IDLE_TIMEOUT_MS = 10 * 60 * 1000
let lastActivityAt = 0
let idleTimerId: NodeJS.Timeout | null = null

function startIdleWatcher(): void {
  if (idleTimerId) clearInterval(idleTimerId)
  idleTimerId = setInterval(() => {
    if (!server || !session) return
    if (Date.now() - lastActivityAt > IDLE_TIMEOUT_MS) {
      console.log('[wifi-share] idle timeout reached — shutting down server')
      void stopShareServer()
    }
  }, 60_000)
}

function stopIdleWatcher(): void {
  if (idleTimerId) {
    clearInterval(idleTimerId)
    idleTimerId = null
  }
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function getStoreFile(): string {
  return join(app.getPath('userData'), 'app-store.json')
}

function readPersistedState(): { libraryTracks: LibraryTrack[]; playlists: Playlist[] } {
  try {
    const raw = readFileSync(getStoreFile(), 'utf8')
    const store = JSON.parse(raw) as Record<string, string>
    const blob = store['music-player-store']
    if (!blob) return { libraryTracks: [], playlists: [] }
    const parsed = JSON.parse(blob) as { state?: { libraryTracks?: LibraryTrack[]; playlists?: Playlist[] } }
    return {
      libraryTracks: parsed.state?.libraryTracks ?? [],
      playlists: parsed.state?.playlists ?? [],
    }
  } catch (err) {
    console.warn('[wifi-share] failed to read store:', err)
    return { libraryTracks: [], playlists: [] }
  }
}

/** Turns track.localPath ("file:///C:/..." or raw "C:\...") into a real OS path. */
function resolveLocalPath(localPath: string | undefined): string | null {
  if (!localPath) return null
  try {
    if (localPath.startsWith('file://')) return fileURLToPath(localPath)
    return localPath
  } catch {
    return null
  }
}

// Interface names created by VMs, containers, VPNs and other virtual stacks.
// Their IPs are NOT reachable from a phone on the WiFi, so they must never win.
const VIRTUAL_IFACE = /(vEthernet|WSL|Hyper-V|VirtualBox|VMware|VMnet|Loopback|Default Switch|TAP|Tailscale|ZeroTier|Hamachi|Bluetooth)/i

function isPrivateIPv4(ip: string): boolean {
  return (
    ip.startsWith('192.168.') ||
    ip.startsWith('10.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(ip)
  )
}

function pickLanIPv4(): string | null {
  const ifaces = networkInterfaces()
  const candidates: Array<{ address: string; name: string }> = []
  for (const [name, addrs] of Object.entries(ifaces)) {
    if (!addrs) continue
    for (const a of addrs) {
      if (a.family !== 'IPv4' || a.internal) continue
      // 169.254.* is APIPA / link-local — a disconnected adapter, never routable.
      if (a.address.startsWith('169.254.')) continue
      candidates.push({ address: a.address, name })
    }
  }

  // Score each candidate: a real (non-virtual) NIC on a home-LAN range wins.
  // This guards against picking a VirtualBox/VMware/WSL/VPN address that the
  // phone cannot reach even though it sits in a private range.
  const score = (c: { address: string; name: string }): number => {
    let s = 0
    if (!VIRTUAL_IFACE.test(c.name)) s += 100 // strongly prefer a real adapter
    if (c.address.startsWith('192.168.')) s += 10
    else if (c.address.startsWith('10.')) s += 8
    else if (isPrivateIPv4(c.address)) s += 4 // 172.16/12 — often WSL/Docker, lower
    return s
  }

  candidates.sort((a, b) => score(b) - score(a))
  return candidates[0]?.address ?? null
}

const MIME_BY_EXT: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.webm': 'audio/webm',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
}

function mimeFor(path: string): string {
  return MIME_BY_EXT[extname(path).toLowerCase()] ?? 'application/octet-stream'
}

function sendJSON(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(body))
}

function streamFile(req: IncomingMessage, res: ServerResponse, filePath: string): void {
  let stat
  try {
    stat = statSync(filePath)
  } catch {
    res.writeHead(404)
    res.end('Not found')
    return
  }

  const range = req.headers.range
  const mime = mimeFor(filePath)

  if (range) {
    const match = /bytes=(\d+)-(\d*)/.exec(range)
    if (match) {
      const start = parseInt(match[1], 10)
      const end = match[2] ? parseInt(match[2], 10) : stat.size - 1
      const safeEnd = Math.min(end, stat.size - 1)
      if (start > safeEnd) {
        res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` })
        res.end()
        return
      }
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${safeEnd}/${stat.size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': safeEnd - start + 1,
        'Content-Type': mime,
      })
      createReadStream(filePath, { start, end: safeEnd }).pipe(res)
      return
    }
  }

  res.writeHead(200, {
    'Content-Length': stat.size,
    'Content-Type': mime,
    'Accept-Ranges': 'bytes',
  })
  createReadStream(filePath).pipe(res)
}

// ── Request handler ──────────────────────────────────────────────────────────

function handleRequest(req: IncomingMessage, res: ServerResponse): void {
  // Permissive CORS so the mobile WebView can fetch directly.
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type')
  res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges')

  if (req.method === 'OPTIONS') {
    res.writeHead(204)
    res.end()
    return
  }

  if (!session) {
    res.writeHead(503)
    res.end('Server not initialised')
    return
  }

  const url = new URL(req.url ?? '/', 'http://localhost')
  const token = url.searchParams.get('token')
  if (token !== session.token) {
    res.writeHead(401, { 'Content-Type': 'text/plain' })
    res.end('Unauthorized')
    return
  }

  // Authenticated request — reset idle timer.
  lastActivityAt = Date.now()

  const path = url.pathname

  // GET /api/manifest
  if (path === '/api/manifest' && req.method === 'GET') {
    const { libraryTracks, playlists } = readPersistedState()
    const tracks = libraryTracks
      .filter((t) => Boolean(resolveLocalPath(t.localPath)))
      .map((t) => {
        const local = resolveLocalPath(t.localPath)!
        let sizeBytes = 0
        try { sizeBytes = statSync(local).size } catch { /* keep 0 */ }
        return {
          id: t.id,
          title: t.title,
          artist: t.artist ?? '',
          album: t.album,
          durationMs: t.durationMs ?? 0,
          sizeBytes,
          hasArtwork: Boolean(t.artworkUrl),
        }
      })
    const manifest: ShareManifest = {
      version: 1,
      serverName: 'Lumen Desktop',
      generatedAt: Date.now(),
      tracks,
      playlists: playlists.map((p) => ({
        id: p.id,
        name: p.name,
        trackIds: p.trackIds,
        createdAt: p.createdAt,
        hasCover: Boolean(p.coverPath && resolveLocalPath(p.coverPath)),
      })),
    }
    sendJSON(res, 200, manifest)
    return
  }

  // GET /api/track/:id
  const trackMatch = /^\/api\/track\/([^/]+)$/.exec(path)
  if (trackMatch && req.method === 'GET') {
    const id = decodeURIComponent(trackMatch[1])
    const { libraryTracks } = readPersistedState()
    const track = libraryTracks.find((t) => t.id === id)
    if (!track) { res.writeHead(404); res.end('Track not found'); return }
    const local = resolveLocalPath(track.localPath)
    if (!local || !existsSync(local)) { res.writeHead(404); res.end('File missing'); return }
    streamFile(req, res, local)
    return
  }

  // GET /api/artwork/:id
  const artMatch = /^\/api\/artwork\/([^/]+)$/.exec(path)
  if (artMatch && req.method === 'GET') {
    const id = decodeURIComponent(artMatch[1])
    const { libraryTracks } = readPersistedState()
    const track = libraryTracks.find((t) => t.id === id)
    if (!track || !track.artworkUrl) { res.writeHead(404); res.end('No artwork'); return }
    const local = resolveLocalPath(track.artworkUrl)
    if (!local || !existsSync(local)) { res.writeHead(404); res.end('Artwork file missing'); return }
    streamFile(req, res, local)
    return
  }

  // GET /api/playlist-cover/:id
  const coverMatch = /^\/api\/playlist-cover\/([^/]+)$/.exec(path)
  if (coverMatch && req.method === 'GET') {
    const id = decodeURIComponent(coverMatch[1])
    const { playlists } = readPersistedState()
    const playlist = playlists.find((p) => p.id === id)
    if (!playlist || !playlist.coverPath) { res.writeHead(404); res.end('No cover'); return }
    const local = resolveLocalPath(playlist.coverPath)
    if (!local || !existsSync(local)) { res.writeHead(404); res.end('Cover file missing'); return }
    streamFile(req, res, local)
    return
  }

  res.writeHead(404)
  res.end('Not found')
}

// ── Lifecycle ────────────────────────────────────────────────────────────────

export async function startShareServer(): Promise<ShareSession> {
  await stopShareServer()

  const token = crypto.randomBytes(12).toString('base64url')

  return new Promise((resolve, reject) => {
    const s = createServer(handleRequest)
    s.on('error', (err) => {
      session = null
      server = null
      reject(err)
    })
    // Port 0 → OS picks a free port.
    s.listen(0, '0.0.0.0', () => {
      const addr = s.address()
      if (!addr || typeof addr === 'string') {
        s.close()
        reject(new Error('Failed to obtain listen address'))
        return
      }
      server = s
      session = {
        port: addr.port,
        token,
        startedAt: Date.now(),
        host: pickLanIPv4(),
      }
      lastActivityAt = Date.now()
      startIdleWatcher()
      resolve(session)
    })
  })
}

export function stopShareServer(): Promise<void> {
  return new Promise((resolve) => {
    stopIdleWatcher()
    if (!server) {
      session = null
      resolve()
      return
    }
    server.close(() => {
      server = null
      session = null
      resolve()
    })
  })
}

export function getShareStatus(): ShareSession | null {
  return session
}
