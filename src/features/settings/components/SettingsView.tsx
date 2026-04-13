import { useEffect, useState } from 'react'
import { useAppStore } from '../../../app/store/useAppStore'

const LANGUAGES = [
  { code: 'es-ES', label: 'Spanish (Spain)' },
  { code: 'es-AR', label: 'Spanish (Argentina)' },
  { code: 'es-MX', label: 'Spanish (Mexico)' },
  { code: 'en-US', label: 'English (US)' },
  { code: 'en-GB', label: 'English (UK)' },
]

interface MicDevice {
  deviceId: string
  label: string
}

function useMicDevices() {
  const [devices, setDevices] = useState<MicDevice[]>([])
  const [permissionNeeded, setPermissionNeeded] = useState(false)

  const enumerate = async () => {
    try {
      const all = await navigator.mediaDevices.enumerateDevices()
      const mics = all
        .filter((d) => d.kind === 'audioinput')
        .map((d, i) => ({
          deviceId: d.deviceId,
          label: d.label || `Microphone ${i + 1}`,
        }))
      setDevices(mics)
      // If labels are all generic, browser hasn't granted permission yet
      const hasLabels = all.some((d) => d.kind === 'audioinput' && d.label)
      setPermissionNeeded(!hasLabels)
    } catch {
      setDevices([])
    }
  }

  useEffect(() => { void enumerate() }, [])

  const requestPermission = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      stream.getTracks().forEach((t) => t.stop())
      await enumerate()
    } catch {
      // user denied
    }
  }

  return { devices, permissionNeeded, requestPermission }
}

export function SettingsView() {
  const voiceSearchEnabled  = useAppStore((s) => s.voiceSearchEnabled)
  const voiceSearchKey      = useAppStore((s) => s.voiceSearchKey)
  const voiceSearchLang     = useAppStore((s) => s.voiceSearchLang)
  const voiceMicDeviceId    = useAppStore((s) => s.voiceMicDeviceId)

  const setVoiceSearchEnabled = useAppStore((s) => s.setVoiceSearchEnabled)
  const setVoiceSearchKey     = useAppStore((s) => s.setVoiceSearchKey)
  const setVoiceSearchLang    = useAppStore((s) => s.setVoiceSearchLang)
  const setVoiceMicDeviceId   = useAppStore((s) => s.setVoiceMicDeviceId)

  const [capturing, setCapturing] = useState(false)
  const { devices, permissionNeeded, requestPermission } = useMicDevices()

  const handleKeyCapture = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    e.preventDefault()
    if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return
    setVoiceSearchKey(e.key.toLowerCase())
    setCapturing(false)
  }

  return (
    <section className="max-w-xl">
      <h2 className="text-xl font-bold text-white tracking-tight mb-7">Settings</h2>

      {/* Voice search card */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 overflow-hidden">
        {/* Section header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800/60">
          <div>
            <p className="text-sm font-semibold text-white">Voice search</p>
            <p className="text-xs text-zinc-500 mt-0.5">
              Press a key to start listening. Say a song or command.
            </p>
          </div>
          <button
            role="switch"
            aria-checked={voiceSearchEnabled}
            onClick={() => setVoiceSearchEnabled(!voiceSearchEnabled)}
            className={[
              "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors",
              voiceSearchEnabled ? "bg-white" : "bg-zinc-700",
            ].join(" ")}
          >
            <span
              className={[
                "inline-block h-3.5 w-3.5 rounded-full bg-black transition-transform shadow",
                voiceSearchEnabled ? "translate-x-4" : "translate-x-1",
              ].join(" ")}
            />
          </button>
        </div>

        {voiceSearchEnabled && (
          <div className="divide-y divide-zinc-800/60">

            {/* Trigger key */}
            <div className="flex items-center justify-between px-5 py-4">
              <div>
                <p className="text-sm text-zinc-200">Trigger key</p>
                <p className="text-xs text-zinc-600 mt-0.5">Key that activates voice search</p>
              </div>
              <button
                onKeyDown={capturing ? handleKeyCapture : undefined}
                onClick={() => setCapturing(true)}
                onBlur={() => setCapturing(false)}
                className={[
                  "min-w-[2.5rem] rounded-lg border px-3 py-1.5 text-sm font-mono font-medium transition-colors outline-none",
                  capturing
                    ? "border-white text-white bg-zinc-800 animate-pulse"
                    : "border-zinc-700 text-zinc-300 bg-zinc-800 hover:border-zinc-500",
                ].join(" ")}
              >
                {capturing ? '…' : voiceSearchKey}
              </button>
            </div>

            {/* Microphone */}
            <div className="flex items-center justify-between px-5 py-4">
              <div>
                <p className="text-sm text-zinc-200">Microphone</p>
                <p className="text-xs text-zinc-600 mt-0.5">Input device for voice recognition</p>
              </div>
              {permissionNeeded ? (
                <button
                  type="button"
                  onClick={() => void requestPermission()}
                  className="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs text-zinc-400 hover:border-zinc-500 hover:text-white transition-colors"
                >
                  Allow microphone
                </button>
              ) : (
                <select
                  value={voiceMicDeviceId}
                  onChange={(e) => setVoiceMicDeviceId(e.currentTarget.value)}
                  className="max-w-[200px] rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-sm text-zinc-200 outline-none focus:border-zinc-500 transition-colors"
                >
                  <option value="">System default</option>
                  {devices.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Language */}
            <div className="flex items-center justify-between px-5 py-4">
              <div>
                <p className="text-sm text-zinc-200">Recognition language</p>
                <p className="text-xs text-zinc-600 mt-0.5">Language used for speech recognition</p>
              </div>
              <select
                value={voiceSearchLang}
                onChange={(e) => setVoiceSearchLang(e.currentTarget.value)}
                className="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-sm text-zinc-200 outline-none focus:border-zinc-500 transition-colors"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>{l.label}</option>
                ))}
              </select>
            </div>

            {/* Model info */}
            <div className="px-5 py-4">
              <p className="text-sm text-zinc-200">Voice model</p>
              <p className="text-xs text-zinc-600 mt-0.5">
                Whisper Base · ~74 MB · offline · downloaded on first use
              </p>
            </div>

          </div>
        )}
      </div>

      {/* Command reference */}
      {voiceSearchEnabled && (
        <div className="mt-5 rounded-xl border border-zinc-800/60 bg-zinc-900/40 px-5 py-4">
          <p className="text-[10px] font-medium uppercase tracking-widest text-zinc-600 mb-3">
            Command reference
          </p>
          <ul className="space-y-1.5 text-xs text-zinc-500">
            <li><span className="text-zinc-300 font-medium">Pon / Play [nombre]</span> — reproducir una canción</li>
            <li><span className="text-zinc-300 font-medium">Pon playlist [nombre]</span> — iniciar una playlist</li>
            <li><span className="text-zinc-300 font-medium">Pausa / Pause</span> — pausar</li>
            <li><span className="text-zinc-300 font-medium">Continuar / Resume</span> — reanudar</li>
            <li><span className="text-zinc-300 font-medium">Siguiente / Next</span> — siguiente canción</li>
            <li><span className="text-zinc-300 font-medium">Anterior / Previous</span> — canción anterior</li>
            <li><span className="text-zinc-300 font-medium">Sube el volumen / Volume up</span> — subir volumen</li>
            <li><span className="text-zinc-300 font-medium">Baja el volumen / Volume down</span> — bajar volumen</li>
          </ul>
        </div>
      )}
    </section>
  )
}
