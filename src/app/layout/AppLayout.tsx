import { LocalLibrarySection } from "../../features/library/components/LocalLibrarySection";
import { PlayerBar } from "../../features/player/components/PlayerBar";

export default function AppLayout() {
  return (
    <div className="flex h-screen overflow-hidden bg-neutral-950 text-white">
      <aside className="w-64 border-r border-neutral-800 bg-black p-6">
        <h1 className="text-2xl font-bold tracking-tight">MusicApp</h1>
        <p className="mt-2 text-sm text-neutral-400">Phase 4 - Local Player Controls</p>
      </aside>

      <div className="flex flex-1 flex-col">
        <main className="flex-1 overflow-y-auto bg-gradient-to-b from-neutral-900 to-neutral-950 p-8">
          <LocalLibrarySection />
        </main>
        <PlayerBar />
      </div>
    </div>
  );
}
