import { useEffect, useState, ChangeEvent } from "react";

function IconPlay() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor">
      <path d="M3 2.5l11 5.5-11 5.5V2.5z" />
    </svg>
  );
}

function IconPause() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor">
      <path d="M3 2h3.5v12H3V2zm6.5 0H13v12H9.5V2z" />
    </svg>
  );
}

function IconPrev() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor">
      <path d="M3 3h1.5v10H3V3zm2.5 5 7-4.5v9L5.5 8z" />
    </svg>
  );
}

function IconNext() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor">
      <path d="M11.5 3H13v10h-1.5V3zm-9 0 7 5-7 5V3z" />
    </svg>
  );
}

function IconClose() {
  return (
    <svg width="10" height="10" viewBox="0 0 16 16" fill="currentColor">
      <path d="M2.146 2.854a.5.5 0 1 1 .708-.708L8 7.293l5.146-5.147a.5.5 0 0 1 .708.708L8.707 8l5.147 5.146a.5.5 0 0 1-.708.708L8 8.707l-5.146 5.147a.5.5 0 0 1-.708-.708L7.293 8 2.146 2.854z"/>
    </svg>
  );
}

function IconOpenMain() {
  return (
    <svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor">
      <path d="M1.5 1h13a.5.5 0 0 1 .5.5v13a.5.5 0 0 1-.5.5h-13a.5.5 0 0 1-.5-.5v-13a.5.5 0 0 1 .5-.5zM2 2v12h12V2H2z"/>
      <path d="M4 5.5A.5.5 0 0 1 4.5 5h7a.5.5 0 0 1 0 1h-7A.5.5 0 0 1 4 5.5z"/>
    </svg>
  );
}

const nodrag = { WebkitAppRegion: 'no-drag' } as React.CSSProperties;
const drag   = { WebkitAppRegion: 'drag'    } as React.CSSProperties;

const empty: MiniPlayerState = {
  title: 'Nothing playing', artist: '', artworkUrl: null,
  isPlaying: false, progressMs: 0, durationMs: 0,
  canGoPrev: false, canGoNext: false,
};

function send(cmd: MiniPlayerCommand) {
  window.miniPlayerAPI.sendCommand(cmd);
}

export function MiniPlayerApp() {
  const [state, setState] = useState<MiniPlayerState>(empty);

  useEffect(() => {
    window.miniPlayerAPI.onState((s) => setState(s));
    return () => window.miniPlayerAPI.removeAllListeners();
  }, []);

  const seekMax    = state.durationMs > 0 ? state.durationMs : 1;
  const seekValue  = Math.min(state.progressMs, seekMax);
  const progressPct = ((seekValue / seekMax) * 100).toFixed(2);

  const handleSeek = (e: ChangeEvent<HTMLInputElement>) =>
    send({ type: 'seek', value: Number(e.currentTarget.value) });

  return (
    <div
      className="flex flex-col w-full h-screen rounded-2xl overflow-hidden border border-zinc-800 bg-zinc-950/95 shadow-2xl select-none"
      style={drag}
    >
      {/* Progress bar */}
      <div className="relative h-[3px] bg-zinc-800 shrink-0">
        <div
          className="h-full bg-white/50"
          style={{ width: `${progressPct}%` }}
        />
        <input
          type="range"
          min={0}
          max={seekMax}
          step={250}
          value={seekValue}
          onChange={handleSeek}
          disabled={state.durationMs === 0}
          aria-label="Seek"
          className="absolute inset-0 w-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
          style={nodrag}
        />
      </div>

      {/* Main row */}
      <div className="flex items-center gap-2.5 px-3 py-2 flex-1 min-h-0">

        {/* Artwork */}
        <div
          className="shrink-0 h-11 w-11 rounded-lg overflow-hidden bg-zinc-900 border border-zinc-800 flex items-center justify-center"
          style={nodrag}
        >
          {state.artworkUrl ? (
            <img src={state.artworkUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" className="text-zinc-700">
              <path d="M9 3a1 1 0 0 0-2 0v5.5a2.5 2.5 0 1 0 2 2.45V3zM8 12.5a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z"/>
            </svg>
          )}
        </div>

        {/* Track info */}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-white leading-tight">
            {state.title}
          </p>
          {state.artist && (
            <p className="truncate text-xs text-zinc-500 mt-0.5">{state.artist}</p>
          )}
        </div>

        {/* Controls */}
        <div className="flex items-center gap-0.5 shrink-0" style={nodrag}>
          <button
            type="button"
            onClick={() => send({ type: 'prev' })}
            disabled={!state.canGoPrev}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-500 hover:text-white disabled:opacity-25 disabled:cursor-not-allowed transition-colors"
          >
            <IconPrev />
          </button>

          <button
            type="button"
            onClick={() => send({ type: 'play-pause' })}
            disabled={!state.title || state.title === 'Nothing playing'}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-zinc-700 bg-zinc-900 text-white hover:border-zinc-500 hover:bg-zinc-800 active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed transition-all mx-0.5"
          >
            {state.isPlaying ? <IconPause /> : <IconPlay />}
          </button>

          <button
            type="button"
            onClick={() => send({ type: 'next' })}
            disabled={!state.canGoNext}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-500 hover:text-white disabled:opacity-25 disabled:cursor-not-allowed transition-colors"
          >
            <IconNext />
          </button>

          <button
            type="button"
            title="Abrir app principal"
            onClick={() => send({ type: 'show-main' })}
            className="flex h-6 w-6 ml-1 items-center justify-center rounded-lg text-zinc-600 hover:text-zinc-300 transition-colors"
          >
            <IconOpenMain />
          </button>

          <button
            type="button"
            title="Cerrar"
            onClick={() => send({ type: 'close' })}
            className="flex h-6 w-6 items-center justify-center rounded-lg text-zinc-600 hover:text-zinc-300 transition-colors"
          >
            <IconClose />
          </button>
        </div>
      </div>
    </div>
  );
}
