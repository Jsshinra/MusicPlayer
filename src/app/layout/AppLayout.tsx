import { LocalLibrarySection } from "../../features/library/components/LocalLibrarySection";
import { PlayerBar } from "../../features/player/components/PlayerBar";
import { AmbientGlow } from "../../shared/components/AmbientGlow";

export default function AppLayout() {
  return (
    <div className="relative flex h-screen overflow-hidden bg-black text-white gap-3 p-3">
      <AmbientGlow />

      <aside className="relative z-10 hidden w-64 shrink-0 rounded-xl border border-zinc-800/60 bg-black/50 backdrop-blur-md px-6 py-8 md:block">
        <h1 className="text-2xl font-semibold tracking-tight text-white">MusicApp</h1>
        <p className="mt-2 text-sm text-zinc-500">Local Player</p>

        <nav className="mt-8 space-y-1">
          <div className="rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-zinc-100">
            Library
          </div>
          <div className="rounded-lg px-3 py-2 text-sm text-zinc-500">Queue</div>
        </nav>
      </aside>

      <div className="relative z-10 flex flex-1 flex-col bg-black/10 rounded-xl overflow-hidden">
        <main className="flex-1 overflow-y-auto px-6 py-6 md:px-8 md:py-8">
          <LocalLibrarySection />
        </main>
        <PlayerBar />
      </div>
    </div>
  );
}
