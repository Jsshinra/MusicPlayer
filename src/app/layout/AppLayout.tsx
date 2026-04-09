import { LocalLibrarySection } from "../../features/library/components/LocalLibrarySection";
import { PlayerBar } from "../../features/player/components/PlayerBar";
import { AmbientGlow } from "../../shared/components/AmbientGlow";
import { Sidebar } from "./Sidebar";

export default function AppLayout() {
  return (
    <div className="relative flex h-screen overflow-hidden bg-black text-white gap-3 p-3">
      <AmbientGlow />

      <Sidebar />

      <div className="relative z-10 flex flex-1 flex-col bg-black/10 rounded-xl overflow-hidden">
        <main className="flex-1 overflow-y-auto px-6 py-6 md:px-8 md:py-8">
          <LocalLibrarySection />
        </main>
        <PlayerBar />
      </div>
    </div>
  );
}
