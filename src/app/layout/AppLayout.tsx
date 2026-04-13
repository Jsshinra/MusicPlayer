import { useEffect, useCallback, useState } from "react";
import { LocalLibrarySection } from "../../features/library/components/LocalLibrarySection";
import { RecentTracksSection } from "../../features/library/components/RecentTracksSection";
import { QueueSection } from "../../features/library/components/QueueSection";
import { YoutubeDownloader } from "../../features/downloader/components/YoutubeDownloader";
import { PlaylistDetailView } from "../../features/playlists/components/PlaylistDetailView";
import { CreatePlaylistModal } from "../../features/playlists/components/CreatePlaylistModal";
import { SettingsView } from "../../features/settings/components/SettingsView";
import { PlayerBar } from "../../features/player/components/PlayerBar";
import { AmbientGlow } from "../../shared/components/AmbientGlow";
import { VoiceSearchOverlay } from "../../shared/components/VoiceSearchOverlay";
import { Sidebar } from "./Sidebar";
import { useAppStore } from "../store/useAppStore";
import { useVoiceSearch } from "../../features/voice/hooks/useVoiceSearch";

export type ActiveView = "library" | "recents" | "queue" | "download" | "playlist-detail" | "settings";

export default function AppLayout() {
  const [activeView, setActiveView] = useState<ActiveView>("library");
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  const voiceSearchEnabled = useAppStore((s) => s.voiceSearchEnabled);
  const voiceSearchKey     = useAppStore((s) => s.voiceSearchKey);

  const { state: voiceState, start: startVoice, dismiss: dismissVoice } = useVoiceSearch();

  const handlePlaylistSelect = (id: string) => {
    setActivePlaylistId(id);
    setActiveView("playlist-detail");
  };

  const handleBackFromPlaylist = () => {
    setActivePlaylistId(null);
    setActiveView("library");
  };

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (!voiceSearchEnabled) return
    // Don't fire when typing in an input/textarea
    const tag = (e.target as HTMLElement).tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement).isContentEditable) return
    if (e.key.toLowerCase() !== voiceSearchKey) return
    if (voiceState.status !== 'idle') return
    e.preventDefault()
    void startVoice()
  }, [voiceSearchEnabled, voiceSearchKey, voiceState.status, startVoice])

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [handleKeyDown])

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
          {activeView === "settings" && <SettingsView />}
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

      <VoiceSearchOverlay state={voiceState} onDismiss={dismissVoice} />
    </div>
  );
}
