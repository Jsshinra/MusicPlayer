import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useAppStore } from "../../../app/store/useAppStore";
import { playerOrchestrator } from "../../../core/player/player-orchestrator";
import { useTranslation } from "../../../shared/i18n/useTranslation";
import type { Track } from "../../../shared/types/music";
import { activeLineIndex, parseLrc } from "../parse-lrc";

type LyricsData = { synced: string | null; plain: string | null; instrumental: boolean };
type LyricsState =
  | { status: "loading" }
  | { status: "found"; data: LyricsData }
  | { status: "not-found" };

// Session cache — the main process caches on disk, this avoids the IPC round-trip
const sessionCache = new Map<string, LyricsState>();

/** Lines sound slightly before their timestamp in most LRCs; highlight a bit early. */
const LEAD_MS = 250;

function useLyrics(track: Track | null): LyricsState {
  const [state, setState] = useState<LyricsState>({ status: "loading" });

  useEffect(() => {
    if (!track) return;
    const cached = sessionCache.get(track.id);
    if (cached) { setState(cached); return; }

    let cancelled = false;
    setState({ status: "loading" });
    window.lyricsAPI
      .get({ title: track.title, artist: track.artist, album: track.album, durationMs: track.durationMs })
      .then((res) => {
        const next: LyricsState = res.ok && res.result ? { status: "found", data: res.result } : { status: "not-found" };
        // Network errors aren't cached, so reopening the panel retries
        if (res.ok) sessionCache.set(track.id, next);
        if (!cancelled) setState(next);
      })
      .catch(() => { if (!cancelled) setState({ status: "not-found" }); });
    return () => { cancelled = true; };
  }, [track]);

  return state;
}

export function LyricsPanel({ track }: { track: Track | null }) {
  const t = useTranslation();
  const progressMs = useAppStore((s) => s.progressMs);
  const state = useLyrics(track);
  const containerRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const syncedLines = useMemo(
    () => (state.status === "found" && state.data.synced ? parseLrc(state.data.synced) : []),
    [state],
  );
  const active = activeLineIndex(syncedLines, progressMs + LEAD_MS);

  // Keep the active line centered — scroll only this container, never the page
  useEffect(() => {
    const container = containerRef.current;
    const line = lineRefs.current[active];
    if (!container || !line) return;
    container.scrollTo({
      top: line.offsetTop - container.clientHeight / 2 + line.clientHeight / 2,
      behavior: "smooth",
    });
  }, [active]);

  let body: ReactNode;
  if (!track) {
    body = null;
  } else if (state.status === "loading") {
    body = <p className="text-sm text-zinc-600">{t.lyricsLoading}</p>;
  } else if (state.status === "not-found") {
    body = <p className="text-sm text-zinc-600">{t.lyricsNotFound}</p>;
  } else if (state.data.instrumental && !state.data.synced && !state.data.plain) {
    body = <p className="text-sm text-zinc-500">Instrumental</p>;
  } else if (syncedLines.length > 0) {
    body = (
      <div className="space-y-3 py-[40%]">
        {syncedLines.map((line, i) => (
          <button
            key={`${line.timeMs}-${i}`}
            ref={(el) => { lineRefs.current[i] = el; }}
            type="button"
            onClick={() => void playerOrchestrator.seek(line.timeMs)}
            className={[
              "block w-full text-left text-[clamp(1rem,2.2vh,1.5rem)] font-semibold leading-snug transition-colors duration-300",
              i === active ? "text-white" : i < active ? "text-zinc-600 hover:text-zinc-400" : "text-zinc-700 hover:text-zinc-400",
            ].join(" ")}
          >
            {line.text || "♪"}
          </button>
        ))}
      </div>
    );
  } else {
    body = (
      <p className="whitespace-pre-line text-[clamp(0.95rem,2vh,1.3rem)] leading-relaxed text-zinc-300">
        {state.data.plain}
      </p>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div ref={containerRef} className="relative flex-1 overflow-y-auto pr-2">
        {body}
      </div>
      <p className="pt-3 text-[10px] uppercase tracking-widest text-zinc-700">{t.lyricsSource}</p>
    </div>
  );
}
