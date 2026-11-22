import { Client } from '@xhayper/discord-rpc'

// ── Instrucciones ─────────────────────────────────────────────────────────────
// 1. Ir a https://discord.com/developers/applications
// 2. Crear una nueva aplicación llamada "Lumen" (o el nombre que quieras)
// 3. Copiar el "Application ID" y pegarlo como CLIENT_ID abajo
// 4. Opcional: en "Rich Presence → Art Assets" subir el ícono como "lumen"
//    para que aparezca la imagen en la actividad
// ─────────────────────────────────────────────────────────────────────────────
const CLIENT_ID = '1493818879246336100'

export interface DiscordTrack {
  title: string
  artist?: string
  album?: string
  progressMs: number
  durationMs: number
  youtubeId?: string
}

function formatMs(ms: number): string {
  const totalSec = Math.floor(ms / 1000)
  const min = Math.floor(totalSec / 60)
  const sec = totalSec % 60
  return `${min}:${sec.toString().padStart(2, '0')}`
}

let rpc: Client | null = null
let reconnectTimer: ReturnType<typeof setTimeout> | null = null
let isConnecting = false
let enabled = true

// Last known state — re-applied after a reconnect
let lastTrack: DiscordTrack | null = null
let lastPlaying = false
let lastView = 'library'
let lastViewLabel = 'Explorando biblioteca'

// Called when the connection is established (used to request a fresh state from renderer)
let onReconnectCallback: (() => void) | null = null

export function setOnReconnect(cb: () => void): void {
  onReconnectCallback = cb
}

// ── Connection ────────────────────────────────────────────────────────────────

async function connect(): Promise<void> {
  if (isConnecting || !enabled) return
  if (rpc) return // already connected

  isConnecting = true

  const client = new Client({ clientId: CLIENT_ID })
  // A failed/errored client was dropped without destroy(), leaking a socket and
  // its listeners on every 15s retry while Discord was closed.
  const discard = () => {
    if (rpc === client) rpc = null
    client.destroy().catch(() => { })
  }

  try {
    client.on('disconnected', () => {
      if (rpc === client) rpc = null
      scheduleReconnect()
    })

    client.on('error', () => {
      discard()
      scheduleReconnect()
    })

    await client.login()
    rpc = client
    isConnecting = false
    console.log('[discord] connected')

    // Apply lastTrack immediately, then ask renderer for a fresh update (with correct progressMs)
    if (lastTrack) {
      await applyActivity(lastTrack, lastPlaying)
    }
    if (onReconnectCallback) {
      onReconnectCallback()
    }
  } catch (err) {
    isConnecting = false
    discard()
    console.warn('[discord] connection failed, retrying in 15s:', err)
    scheduleReconnect()
  }
}

function scheduleReconnect(): void {
  if (reconnectTimer || !enabled) return
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null
    void connect()
  }, 15_000)
}

// ── Activity ──────────────────────────────────────────────────────────────────

const trunc = (s: string, max = 128) => s.length > max ? s.slice(0, max - 1) + '…' : s

async function applyActivity(track: DiscordTrack | null, playing: boolean): Promise<void> {
  if (!rpc) return

  try {
    if (!track) {
      await rpc.user?.setActivity({
        details: trunc(lastViewLabel),
        largeImageKey: 'lumen',
        instance: false,
      })
      console.log('[discord] browsing:', lastViewLabel)
      return
    }

    const timeText = track.durationMs > 0
      ? `${formatMs(track.progressMs)} / ${formatMs(track.durationMs)}`
      : formatMs(track.progressMs)

    const thumbnailUrl = track.youtubeId
      ? `https://i.ytimg.com/vi/${track.youtubeId}/hqdefault.jpg`
      : undefined

    const artist = track.artist || 'Unknown Artist'
    const state = playing ? artist : '⏸ Pausado'

    const now = Date.now()
    const position = track.progressMs / 1000
    const duration = track.durationMs / 1000
    await rpc.user?.setActivity({
      type: 2,
      details: trunc(track.title),
      state: trunc(state),
      startTimestamp: playing ? new Date(now - position * 1000) : undefined,
      endTimestamp: playing ? new Date(now + (duration - position) * 1000) : undefined,
      largeImageKey: thumbnailUrl ?? 'lumen',
      smallImageKey: playing ? 'playing' : 'paused',
      smallImageText: playing ? 'Playing' : 'Paused',
      buttons: [
        { label: 'Download Lumen', url: 'https://lumenmusic.onrender.com/' },
      ],
      instance: false,
    })
    console.log('[discord] activity set:', track.title, playing ? '▶' : '⏸')
  } catch (err) {
    console.warn('[discord] setActivity failed, assuming dead connection:', err)
    rpc = null
    scheduleReconnect()
  }
}

// ── Public API ────────────────────────────────────────────────────────────────

export async function initDiscord(): Promise<void> {
  void connect()
}

export async function updateDiscordActivity(
  track: DiscordTrack | null,
  playing: boolean
): Promise<void> {
  lastTrack = track
  lastPlaying = playing

  if (!enabled) return

  if (!rpc) {
    void connect()
    return
  }

  await applyActivity(track, playing)
}

const VIEW_LABELS: Record<string, string> = {
  library:           'Explorando biblioteca',
  recents:           'Explorando recientes',
  queue:             'Viendo la cola',
  download:          'Descargando música',
  'spotify-download':'Descargando música',
  settings:          'En ajustes',
  radio:             'En la radio',
}

export function setDiscordView(view: string, playlistName?: string): void {
  lastView = view
  lastViewLabel = view === 'playlist-detail' && playlistName
    ? `Explorando: ${playlistName}`
    : (VIEW_LABELS[view] ?? 'Explorando Lumen')

  // Only update Discord if there's no track playing
  if (!lastTrack && enabled && rpc) {
    void applyActivity(null, false)
  }
}

export function setDiscordEnabled(value: boolean): void {
  enabled = value

  if (!value) {
    // Clear activity immediately and cancel pending reconnect
    if (reconnectTimer) {
      clearTimeout(reconnectTimer)
      reconnectTimer = null
    }
    if (rpc) {
      rpc.user?.clearActivity().catch(() => { })
    }
  } else {
    // Re-enable: connect and re-apply last state
    void connect()
  }
}

export async function destroyDiscord(): Promise<void> {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer)
    reconnectTimer = null
  }
  if (rpc) {
    try { await rpc.user?.clearActivity() } catch { /* ignore */ }
    rpc.destroy().catch(() => { })
    rpc = null
  }
}
