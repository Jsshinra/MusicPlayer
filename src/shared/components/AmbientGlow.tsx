import { CSSProperties, useMemo } from "react";
import { useAppStore } from "../../app/store/useAppStore";

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * AmbientGlow — tres orbes grises grandes con blur alto.
 *
 * Reactividad:
 *  · playing  → opacidad completa, pulse rápido (~3s)
 *  · paused   → opacidad reducida, pulse lento (~6s)
 *  · idle     → muy tenue, pulse muy lento (~12s)
 *  · volume   → escala la opacidad global
 *  · progress → desplaza suavemente el orbe central
 */
export function AmbientGlow() {
  const playbackState = useAppStore((s) => s.playbackState);
  const volume = useAppStore((s) => s.volume);
  const progressMs = useAppStore((s) => s.progressMs);
  const durationMs = useAppStore((s) => s.durationMs);

  const progressRatio = durationMs > 0 ? clamp(progressMs / durationMs, 0, 1) : 0;
  const volumeRatio = clamp(volume / 100, 0, 1);

  const params = useMemo(() => {
    const isPlaying = playbackState === "playing";
    const isPaused = playbackState === "paused";

    // Opacidad global: idle es 1 (siempre visible), playing/paused modulan
    // hacia arriba. El volumen ajusta ±20% extra.
    const baseOpacity = isPlaying ? 1 : isPaused ? 0.8 : 1;
    const opacity = baseOpacity * (0.8 + volumeRatio * 0.2);

    // Velocidad del pulse de Tailwind la sobreescribimos vía animationDuration
    const pulseDuration = isPlaying ? "3s" : isPaused ? "6s" : "12s";

    // Progreso → mueve ligeramente el orbe del medio (orbe 3)
    const orbe3Left = 38 + progressRatio * 8; // 38% → 46%

    return { opacity, pulseDuration, orbe3Left };
  }, [playbackState, progressRatio, volumeRatio]);

  // Todos los orbes comparten la misma duración de animación
  const sharedAnim: CSSProperties = {
    animationDuration: params.pulseDuration,
  };

  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
      style={{ opacity: params.opacity, transition: "opacity 1.2s ease" }}
    >
      {/* Orbe 1 — superior izquierdo */}
      <div
        className="absolute top-[10%] left-[30%] w-[600px] h-[600px] bg-gradient-to-br from-gray-500/30 to-gray-700/25 rounded-full blur-[150px] animate-pulse"
        style={sharedAnim}
      />

      {/* Orbe 2 — centro derecho */}
      <div
        className="absolute top-[40%] right-[15%] w-[700px] h-[700px] bg-gradient-to-tl from-gray-600/25 to-gray-500/20 rounded-full blur-[160px] animate-pulse"
        style={{ ...sharedAnim, animationDelay: "0.8s" }}
      />

      {/* Orbe 3 — inferior central, se desplaza con el progreso */}
      <div
        className="absolute bottom-[15%] w-[500px] h-[500px] bg-gradient-to-tr from-gray-700/20 to-gray-600/30 rounded-full blur-[140px] animate-pulse"
        style={{
          ...sharedAnim,
          animationDelay: "1.6s",
          left: `${params.orbe3Left}%`,
          transition: "left 2s ease",
        }}
      />
    </div>
  );
}
