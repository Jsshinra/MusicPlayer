import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import QRCode from 'qrcode'

interface Props {
  onClose: () => void
}

interface Session {
  port: number
  token: string
  host: string | null
  startedAt: number
}

interface PairingPayload {
  v: 1
  host: string
  port: number
  token: string
  name: string
}

export function WifiShareModal({ onClose }: Props) {
  const [session, setSession] = useState<Session | null>(null)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null)
  const [copied, setCopied] = useState<'url' | 'token' | null>(null)
  const startedOnceRef = useRef(false)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const status = await window.wifiShareAPI.status()
      if (cancelled) return
      if (status && status.host) {
        setSession(status)
      } else if (!startedOnceRef.current) {
        startedOnceRef.current = true
        await start()
      }
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!session || !session.host) {
      setQrDataUrl(null)
      return
    }
    const payload: PairingPayload = {
      v: 1,
      host: session.host,
      port: session.port,
      token: session.token,
      name: 'Lumen Desktop',
    }
    // Standard dark-on-light modules: html5-qrcode (zxing) on the mobile app
    // cannot decode inverted QR codes, so the palette must NOT be flipped to
    // match the dark UI. margin >= 4 keeps the quiet zone the spec requires.
    QRCode.toDataURL(JSON.stringify(payload), {
      errorCorrectionLevel: 'M',
      margin: 4,
      width: 320,
      color: { dark: '#09090b', light: '#ffffff' },
    })
      .then((url) => setQrDataUrl(url))
      .catch((err) => {
        console.error('[wifi-share] qr generation failed', err)
        setQrDataUrl(null)
      })
  }, [session])

  async function start() {
    setError(null)
    setStarting(true)
    try {
      const s = await window.wifiShareAPI.start()
      if (!s.host) {
        setError('No se detectó interfaz de red local. Conectate a una red WiFi y reintentá.')
        await window.wifiShareAPI.stop()
        setSession(null)
        return
      }
      setSession(s)
    } catch (err) {
      setError(`No se pudo iniciar el servidor: ${(err as Error).message}`)
    } finally {
      setStarting(false)
    }
  }

  async function stop() {
    await window.wifiShareAPI.stop()
    setSession(null)
  }

  // Closing the modal does NOT stop the server — that would force a new
  // token every time the user briefly hides the QR. The server auto-shuts
  // down after ~10 min of inactivity (see wifi-share-handler.ts) or when
  // the user hits "Detener" explicitly.
  function handleClose() {
    onClose()
  }

  async function copyText(text: string, kind: 'url' | 'token') {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(kind)
      window.setTimeout(() => {
        setCopied((current) => (current === kind ? null : current))
      }, 1400)
    } catch (err) {
      console.warn('[wifi-share] clipboard write failed', err)
    }
  }

  const httpUrl = session && session.host
    ? `http://${session.host}:${session.port}`
    : null

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-4 animate-modal-backdrop"
      onClick={(e) => { if (e.target === e.currentTarget) handleClose() }}
    >
      <div className="w-full max-w-md bg-zinc-900/95 border border-zinc-800 rounded-2xl overflow-hidden shadow-2xl shadow-black/50 animate-modal-card">

        {/* Header */}
        <div className="flex items-start justify-between px-6 pt-5 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-800/80 border border-zinc-700/60 text-zinc-300">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12.55a11 11 0 0 1 14.08 0" />
                <path d="M1.42 9a16 16 0 0 1 21.16 0" />
                <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
                <line x1="12" y1="20" x2="12.01" y2="20" />
              </svg>
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white tracking-tight leading-tight">Compartir por WiFi</h2>
              <p className="text-[11px] text-zinc-500 mt-0.5 leading-tight">Sincronizá tu biblioteca con la app móvil</p>
            </div>
          </div>
          <button
            onClick={() => handleClose()}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-500 hover:text-white hover:bg-zinc-800 transition-colors"
            aria-label="Cerrar"
          >
            <svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor">
              <path d="M2.146 2.854a.5.5 0 1 1 .708-.708L8 7.293l5.146-5.147a.5.5 0 0 1 .708.708L8.707 8l5.147 5.146a.5.5 0 0 1-.708.708L8 8.707l-5.146 5.147a.5.5 0 0 1-.708-.708L7.293 8 2.146 2.854z" />
            </svg>
          </button>
        </div>

        <div className="mx-6 border-t border-zinc-800/60" />

        {/* Body */}
        <div className="px-6 py-5">
          {error && (
            <div className="mb-4 rounded-lg border border-red-900/50 bg-red-950/40 px-3 py-2.5 text-xs text-red-300 animate-fade-in-up">
              {error}
            </div>
          )}

          {!session && !error && (
            <div className="text-center py-8 animate-fade-in-up">
              {starting ? (
                <>
                  <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center">
                    <svg className="animate-spin text-zinc-400" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" d="M12 3a9 9 0 0 1 9 9" />
                    </svg>
                  </div>
                  <p className="text-sm text-zinc-400">Iniciando servidor…</p>
                </>
              ) : (
                <>
                  <p className="text-sm text-zinc-400 mb-5 max-w-xs mx-auto leading-relaxed">
                    Vamos a iniciar un pequeño servidor en tu red local para que el móvil pueda descargar tus canciones.
                  </p>
                  <button
                    type="button"
                    onClick={() => void start()}
                    disabled={starting}
                    className="rounded-lg bg-white px-4 py-2 text-sm font-medium text-black hover:bg-zinc-200 disabled:opacity-50 transition-colors"
                  >
                    Iniciar
                  </button>
                </>
              )}
            </div>
          )}

          {session && (
            <div className="flex flex-col items-center gap-5 animate-fade-in-up">
              {/* Status pill */}
              <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 animate-pulse-ring" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                </span>
                <span className="text-[11px] font-medium text-emerald-300 tracking-wide">Servidor activo</span>
              </div>

              <p className="text-xs text-zinc-400 text-center max-w-xs leading-relaxed">
                En la app móvil, andá a <span className="font-medium text-zinc-200">Configuración → Importar desde PC</span> y escaneá este código.
              </p>
              <p className="text-[10px] text-zinc-600 text-center max-w-xs leading-relaxed -mt-2">
                Se apaga solo después de 10 min sin actividad.
              </p>

              {/* QR with soft frame */}
              <div className="relative">
                <div className="absolute -inset-1 rounded-2xl bg-gradient-to-br from-zinc-700/40 via-zinc-800/20 to-transparent blur-md" />
                {qrDataUrl ? (
                  <img
                    key={qrDataUrl}
                    src={qrDataUrl}
                    alt="QR de pareo"
                    className="relative h-64 w-64 rounded-xl bg-zinc-950 border border-zinc-800 p-2 animate-qr-in"
                  />
                ) : (
                  <div className="relative h-64 w-64 flex items-center justify-center rounded-xl bg-zinc-950 border border-zinc-800">
                    <svg className="animate-spin text-zinc-600" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" d="M12 3a9 9 0 0 1 9 9" />
                    </svg>
                  </div>
                )}
              </div>

              {/* Manual connection details */}
              <div className="w-full rounded-xl bg-zinc-950/80 border border-zinc-800 overflow-hidden">
                <div className="px-3 pt-2.5 pb-1.5">
                  <p className="text-[10px] uppercase tracking-widest text-zinc-600">O ingresá manualmente</p>
                </div>

                <button
                  type="button"
                  onClick={() => httpUrl && void copyText(httpUrl, 'url')}
                  className="group w-full flex items-center justify-between gap-2 px-3 py-2 hover:bg-zinc-900/60 transition-colors border-t border-zinc-800/60"
                  title="Copiar dirección"
                >
                  <span className="text-xs font-mono text-zinc-300 break-all text-left">{httpUrl}</span>
                  <span className="shrink-0 text-zinc-500 group-hover:text-zinc-300 transition-colors">
                    {copied === 'url' ? (
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-emerald-400">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    ) : (
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="9" y="9" width="13" height="13" rx="2" />
                        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                      </svg>
                    )}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => void copyText(session.token, 'token')}
                  className="group w-full flex items-center justify-between gap-2 px-3 py-2 hover:bg-zinc-900/60 transition-colors border-t border-zinc-800/60"
                  title="Copiar token"
                >
                  <span className="text-[11px] font-mono text-zinc-500 break-all text-left">
                    <span className="text-zinc-600">Token: </span>{session.token}
                  </span>
                  <span className="shrink-0 text-zinc-500 group-hover:text-zinc-300 transition-colors">
                    {copied === 'token' ? (
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-emerald-400">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    ) : (
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="9" y="9" width="13" height="13" rx="2" />
                        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                      </svg>
                    )}
                  </span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => void stop()}
                className="text-xs text-zinc-500 hover:text-red-400 transition-colors"
              >
                Detener servidor
              </button>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}
