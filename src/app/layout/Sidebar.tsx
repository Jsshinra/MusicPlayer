import type { ReactNode } from "react";
import type { ActiveView } from "./AppLayout";
import { useAppStore } from "../../app/store/useAppStore";
import { localPathToFileUri } from "../../shared/utils/local-file-uri";
import { useTranslation } from "../../shared/i18n/useTranslation";

function IconLibrary() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M1 2.5A1.5 1.5 0 0 1 2.5 1h3A1.5 1.5 0 0 1 7 2.5v3A1.5 1.5 0 0 1 5.5 7h-3A1.5 1.5 0 0 1 1 5.5v-3zm8 0A1.5 1.5 0 0 1 10.5 1h3A1.5 1.5 0 0 1 15 2.5v3A1.5 1.5 0 0 1 13.5 7h-3A1.5 1.5 0 0 1 9 5.5v-3zm-8 8A1.5 1.5 0 0 1 2.5 9h3A1.5 1.5 0 0 1 7 10.5v3A1.5 1.5 0 0 1 5.5 15h-3A1.5 1.5 0 0 1 1 13.5v-3zm8 0A1.5 1.5 0 0 1 10.5 9h3A1.5 1.5 0 0 1 15 10.5v3A1.5 1.5 0 0 1 13.5 15h-3A1.5 1.5 0 0 1 9 13.5v-3z" />
    </svg>
  );
}

function IconQueue() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M2 2.5a.5.5 0 0 1 .5-.5h11a.5.5 0 0 1 0 1h-11a.5.5 0 0 1-.5-.5zm0 4a.5.5 0 0 1 .5-.5h11a.5.5 0 0 1 0 1h-11A.5.5 0 0 1 2 6.5zm0 4a.5.5 0 0 1 .5-.5H8a.5.5 0 0 1 0 1H2.5a.5.5 0 0 1-.5-.5zm9 .146 3.5 2-3.5 2v-4z" />
    </svg>
  );
}

function IconDownload() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M8.051 1.999h.089c.822.003 4.987.033 6.11.335a2.01 2.01 0 0 1 1.415 1.42c.101.38.172.883.22 1.402l.01.104.022.26.008.104c.065.914.073 1.77.074 1.957v.075c-.001.194-.01 1.108-.082 2.06l-.008.105-.009.104c-.05.572-.124 1.14-.235 1.558a2.01 2.01 0 0 1-1.415 1.42c-1.16.312-5.569.334-6.18.335h-.142c-.309 0-1.587-.006-2.927-.052l-.17-.006-.087-.004-.171-.007-.171-.007c-1.11-.049-2.167-.128-2.654-.26a2.01 2.01 0 0 1-1.415-1.419c-.111-.417-.185-.986-.235-1.558L.09 9.82l-.008-.104A31.4 31.4 0 0 1 0 7.68v-.123c.002-.215.01-.958.064-1.778l.007-.103.003-.052.008-.104.022-.26.01-.104c.048-.519.119-1.023.22-1.402a2.01 2.01 0 0 1 1.415-1.42c.487-.13 1.544-.21 2.654-.26l.17-.007.172-.006.086-.003.171-.007A99.788 99.788 0 0 1 7.858 2h.193zM6.4 5.209v4.818l4.157-2.408L6.4 5.209z" />
    </svg>
  );
}

function IconSpotify() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M8 0a8 8 0 1 0 0 16A8 8 0 0 0 8 0zm3.669 11.538a.498.498 0 0 1-.686.165c-1.879-1.147-4.243-1.407-7.028-.77a.499.499 0 0 1-.222-.973c3.048-.696 5.662-.397 7.77.892a.5.5 0 0 1 .166.686zm.979-2.178a.624.624 0 0 1-.858.205c-2.15-1.321-5.428-1.704-7.972-.932a.625.625 0 0 1-.362-1.194c2.905-.881 6.517-.454 8.986 1.063a.624.624 0 0 1 .206.858zm.084-2.268C10.154 5.56 5.9 5.419 3.438 6.166a.748.748 0 1 1-.434-1.432c2.825-.857 7.523-.692 10.492 1.07a.747.747 0 1 1-.764 1.288z" />
    </svg>
  );
}

function IconRadio() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M3.05 3.05a7 7 0 0 0 0 9.9.5.5 0 0 1-.707.707 8 8 0 0 1 0-11.314.5.5 0 0 1 .707.707zm2.122 2.122a4 4 0 0 0 0 5.656.5.5 0 1 1-.707.707 5 5 0 0 1 0-7.07.5.5 0 0 1 .707.707zm5.656-.707a.5.5 0 0 1 .707 0 5 5 0 0 1 0 7.07.5.5 0 0 1-.707-.707 4 4 0 0 0 0-5.656.5.5 0 0 1 0-.707zm2.122-2.122a.5.5 0 0 1 .707 0 8 8 0 0 1 0 11.314.5.5 0 0 1-.707-.707 7 7 0 0 0 0-9.9.5.5 0 0 1 0-.707zM8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM6 8a2 2 0 1 1 4 0 2 2 0 0 1-4 0z"/>
    </svg>
  )
}

function IconClock() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M8 3.5a.5.5 0 0 0-1 0V9a.5.5 0 0 0 .252.434l3.5 2a.5.5 0 0 0 .496-.868L8 8.71V3.5z" />
      <path d="M8 16A8 8 0 1 0 8 0a8 8 0 0 0 0 16zm7-8A7 7 0 1 1 1 8a7 7 0 0 1 14 0z" />
    </svg>
  );
}

function IconLogoMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden>
      <rect x="2" y="7" width="2.5" height="6" rx="1.25" fill="white" fillOpacity="0.9" />
      <rect x="6" y="4" width="2.5" height="12" rx="1.25" fill="white" fillOpacity="0.65" />
      <rect x="10" y="6" width="2.5" height="8" rx="1.25" fill="white" fillOpacity="0.45" />
      <rect x="14" y="9" width="2.5" height="5" rx="1.25" fill="white" fillOpacity="0.28" />
    </svg>
  );
}

function IconMusic() {
  return (
    <svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M6 13c0 1.105-1.12 2-2.5 2S1 14.105 1 13c0-1.104 1.12-2 2.5-2s2.5.896 2.5 2zm9-2c0 1.105-1.12 2-2.5 2s-2.5-.895-2.5-2 1.12-2 2.5-2 2.5.895 2.5 2z" />
      <path fillRule="evenodd" d="M14 11V2h1v9h-1zM6 3v10H5V3h1z" />
      <path d="M5 2.905a1 1 0 0 1 .9-.995l8-.8a1 1 0 0 1 1.1.995V3L5 4V2.905z" />
    </svg>
  );
}

interface NavItemProps {
  icon: ReactNode;
  label: string;
  badge?: number;
  active?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}

function NavItem({ icon, label, badge, active = false, disabled = false, onClick }: NavItemProps) {
  return (
    <div
      role="button"
      aria-current={active ? "page" : undefined}
      onClick={disabled ? undefined : onClick}
      className={[
        "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors duration-100 select-none",
        active
          ? "bg-zinc-900 text-white"
          : disabled
            ? "cursor-not-allowed text-zinc-700"
            : "cursor-pointer text-zinc-500 hover:text-zinc-300",
      ].join(" ")}
    >
      <span className={["shrink-0 transition-colors duration-100", active ? "text-zinc-300" : "text-zinc-700"].join(" ")}>
        {icon}
      </span>
      <span className="font-medium tracking-tight flex-1">{label}</span>
      {badge !== undefined && badge > 0 && (
        <span className="text-[10px] font-medium tabular-nums text-zinc-600 bg-zinc-900 px-1.5 py-0.5 rounded-full">
          {badge}
        </span>
      )}
      {active && !badge && (
        <span className="ml-auto h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
      )}
    </div>
  );
}

interface SidebarProps {
  activeView: ActiveView;
  onViewChange: (view: ActiveView) => void;
  activePlaylistId: string | null;
  onPlaylistSelect: (id: string) => void;
  onCreatePlaylist: () => void;
}

export function Sidebar({ activeView, onViewChange, activePlaylistId, onPlaylistSelect, onCreatePlaylist }: SidebarProps) {
  const t = useTranslation();
  const recentCount = useAppStore((s) => s.recentTracks.length);
  const libraryCount = useAppStore((s) => s.libraryTracks.length);
  const playlists = useAppStore((s) => s.playlists);

  return (
    <aside className="relative z-10 hidden w-64 shrink-0 flex-col rounded-xl border border-zinc-800/60 bg-black/50 backdrop-blur-md md:flex">
      {/* Header */}
      <div className="px-5 pt-7 pb-6 shrink-0">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900">
            <IconLogoMark />
          </div>
          <div>
            <h1 className="text-sm font-semibold tracking-tight text-white leading-none">
              Lumen
            </h1>
            <p className="mt-0.5 text-[11px] text-zinc-600 leading-none">
              Local Player
            </p>
          </div>
        </div>
      </div>

      {/* Divider */}
      <div className="mx-5 border-t border-zinc-800/60 shrink-0" />

      {/* Navigation — scrollable so many playlists don't overflow */}
      <nav className="flex-1 overflow-y-auto px-3 pt-5 pb-4">
        {/* Browse section */}
        <p className="mb-2 px-3 text-[10px] font-medium uppercase tracking-widest text-zinc-700">
          {t.browse}
        </p>
        <div className="space-y-0.5">
          <NavItem
            icon={<IconLibrary />}
            label={t.library}
            badge={libraryCount > 0 ? libraryCount : undefined}
            active={activeView === "library"}
            onClick={() => onViewChange("library")}
          />
          <NavItem
            icon={<IconQueue />}
            label={t.queue}
            active={activeView === "queue"}
            onClick={() => onViewChange("queue")}
          />
          <NavItem
            icon={<IconRadio />}
            label={t.radio}
            active={activeView === "radio"}
            onClick={() => onViewChange("radio")}
          />
          <NavItem
            icon={<IconClock />}
            label={t.recentlyPlayed}
            badge={recentCount > 0 ? recentCount : undefined}
            active={activeView === "recents"}
            onClick={() => onViewChange("recents")}
          />
          <NavItem
            icon={<IconDownload />}
            label={t.youtubeDownloader}
            active={activeView === "download"}
            onClick={() => onViewChange("download")}
          />
          <NavItem
            icon={<IconSpotify />}
            label={t.spotifyDownloader}
            active={activeView === "spotify-download"}
            onClick={() => onViewChange("spotify-download")}
          />
        </div>

        {/* Playlists section */}
        <div className="mt-5">
          <div className="flex items-center justify-between px-3 mb-2">
            <p className="text-[10px] font-medium uppercase tracking-widest text-zinc-700">
              {t.playlists}
            </p>
            <button
              onClick={onCreatePlaylist}
              aria-label="Create playlist"
              className="flex h-5 w-5 items-center justify-center rounded text-zinc-600 hover:text-zinc-300 hover:bg-zinc-800 transition-colors"
            >
              <svg width="10" height="10" viewBox="0 0 16 16" fill="currentColor">
                <path d="M8 1.5a.5.5 0 0 1 .5.5v5.5H14a.5.5 0 0 1 0 1H8.5V14a.5.5 0 0 1-1 0V8.5H2a.5.5 0 0 1 0-1h5.5V2a.5.5 0 0 1 .5-.5z" />
              </svg>
            </button>
          </div>

          {playlists.length === 0 ? (
            <p className="px-3 text-[11px] text-zinc-700 italic">{t.noPlaylistsYet}</p>
          ) : (
            <div className="space-y-0.5">
              {playlists.map((pl) => {
                const isActive = activeView === "playlist-detail" && activePlaylistId === pl.id;
                return (
                  <div
                    key={pl.id}
                    role="button"
                    onClick={() => onPlaylistSelect(pl.id)}
                    className={[
                      "flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-sm transition-colors duration-100 select-none cursor-pointer",
                      isActive ? "bg-zinc-900 text-white" : "text-zinc-500 hover:text-zinc-300",
                    ].join(" ")}
                  >
                    {/* Mini cover */}
                    <div className="h-6 w-6 shrink-0 rounded overflow-hidden bg-zinc-800 flex items-center justify-center">
                      {pl.coverPath ? (
                        <img
                          src={localPathToFileUri(pl.coverPath)}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="text-zinc-600">
                          <IconMusic />
                        </span>
                      )}
                    </div>

                    <span className="font-medium tracking-tight flex-1 truncate">{pl.name}</span>

                    {isActive && (
                      <span className="ml-auto h-1.5 w-1.5 rounded-full shrink-0" style={{ backgroundColor: 'var(--accent)' }} />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </nav>

      {/* Footer */}
      <div className="px-3 pb-4 pt-3 border-t border-zinc-800/40 shrink-0">
        <div
          role="button"
          onClick={() => onViewChange("settings")}
          className={[
            "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors duration-100 select-none cursor-pointer",
            activeView === "settings"
              ? "bg-zinc-900 text-white"
              : "text-zinc-500 hover:text-zinc-300",
          ].join(" ")}
        >
          <span className={["shrink-0 transition-colors duration-100", activeView === "settings" ? "text-zinc-300" : "text-zinc-700"].join(" ")}>
            <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
              <path d="M8 4.754a3.246 3.246 0 1 0 0 6.492 3.246 3.246 0 0 0 0-6.492zM5.754 8a2.246 2.246 0 1 1 4.492 0 2.246 2.246 0 0 1-4.492 0z" />
              <path d="M9.796 1.343c-.527-1.79-3.065-1.79-3.592 0l-.094.319a.873.873 0 0 1-1.255.52l-.292-.16c-1.64-.892-3.433.902-2.54 2.541l.159.292a.873.873 0 0 1-.52 1.255l-.319.094c-1.79.527-1.79 3.065 0 3.592l.319.094a.873.873 0 0 1 .52 1.255l-.16.292c-.892 1.64.901 3.434 2.541 2.54l.292-.159a.873.873 0 0 1 1.255.52l.094.319c.527 1.79 3.065 1.79 3.592 0l.094-.319a.873.873 0 0 1 1.255-.52l.292.16c1.64.893 3.434-.902 2.54-2.541l-.159-.292a.873.873 0 0 1 .52-1.255l.319-.094c1.79-.527 1.79-3.065 0-3.592l-.319-.094a.873.873 0 0 1-.52-1.255l.16-.292c.893-1.64-.902-3.433-2.541-2.54l-.292.159a.873.873 0 0 1-1.255-.52l-.094-.319zm-2.633.283c.246-.835 1.428-.835 1.674 0l.094.319a1.873 1.873 0 0 0 2.693 1.115l.291-.16c.764-.415 1.6.42 1.184 1.185l-.159.292a1.873 1.873 0 0 0 1.116 2.692l.318.094c.835.246.835 1.428 0 1.674l-.319.094a1.873 1.873 0 0 0-1.115 2.693l.16.291c.415.764-.42 1.6-1.185 1.184l-.291-.159a1.873 1.873 0 0 0-2.693 1.116l-.094.318c-.246.835-1.428.835-1.674 0l-.094-.319a1.873 1.873 0 0 0-2.692-1.115l-.292.16c-.764.415-1.6-.42-1.184-1.185l.159-.291A1.873 1.873 0 0 0 1.945 8.93l-.319-.094c-.835-.246-.835-1.428 0-1.674l.319-.094A1.873 1.873 0 0 0 3.06 4.474l-.16-.292c-.415-.764.42-1.6 1.185-1.184l.292.159a1.873 1.873 0 0 0 2.692-1.115l.094-.319z" />
            </svg>
          </span>
          <span className="font-medium tracking-tight flex-1">{t.settings}</span>
          {activeView === "settings" && (
            <span className="ml-auto h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
          )}
        </div>
        <p className="mt-2 px-3 text-[10px] text-zinc-700 tracking-wide">
          v1.1.1
        </p>
      </div>
    </aside>
  );
}
