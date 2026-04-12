import { useState } from "react";
import { LocalLibrarySection } from "../../features/library/components/LocalLibrarySection";
import { RecentTracksSection } from "../../features/library/components/RecentTracksSection";
import { QueueSection } from "../../features/library/components/QueueSection";
import { YoutubeDownloader } from "../../features/downloader/components/YoutubeDownloader";
import { PlaylistDetailView } from "../../features/playlists/components/PlaylistDetailView";
import { CreatePlaylistModal } from "../../features/playlists/components/CreatePlaylistModal";
import { PlayerBar } from "../../features/player/components/PlayerBar";
import { AmbientGlow } from "../../shared/components/AmbientGlow";
import { Sidebar } from "./Sidebar";

export type ActiveView = "library" | "recents" | "queue" | "download" | "playlist-detail";

export default function AppLayout() {
  const [activeView, setActiveView] = useState<ActiveView>("library");
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  const handlePlaylistSelect = (id: string) => {
    setActivePlaylistId(id);
    setActiveView("playlist-detail");
  };

  const handleBackFromPlaylist = () => {
    setActivePlaylistId(null);
    setActiveView("library");
  };

  return (
    <div className="relative flex h-screen overflow-hidden bg-black text-white gap-3 p-3">
      <AmbientGlow />
      <Sidebar
        activeView={activeView}
        onViewChange={setActiveView}
        activePlaylistId={activePlaylistId}
        onPlaylistSelect={handlePlaylistSelect}
        onCreatePlaylist={() => setIsCreateModalOpen(true)}
      />
      <div className="relative z-10 flex flex-1 flex-col bg-black/10 rounded-xl overflow-hidden">
        <main className="flex-1 overflow-y-auto px-6 py-6 md:px-8 md:py-8">
          {activeView === "library" && <LocalLibrarySection />}
          {activeView === "recents" && <RecentTracksSection />}
          {activeView === "queue" && <QueueSection />}
          {activeView === "playlist-detail" && activePlaylistId && (
            <PlaylistDetailView
              playlistId={activePlaylistId}
              onBack={handleBackFromPlaylist}
            />
          )}
          {/* Always mounted so the download:done listener survives view changes */}
          <div style={{ display: activeView === "download" ? undefined : "none" }}>
            <YoutubeDownloader />
          </div>
        </main>
        <PlayerBar />
      </div>

      {isCreateModalOpen && (
        <CreatePlaylistModal onClose={() => setIsCreateModalOpen(false)} />
      )}
    </div>
  );
}
