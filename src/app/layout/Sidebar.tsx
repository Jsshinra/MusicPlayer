import type { ReactNode } from "react";
import type { ActiveView } from "./AppLayout";
import { useAppStore } from "../../app/store/useAppStore";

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
      <rect x="2"  y="7"  width="2.5" height="6"  rx="1.25" fill="white" fillOpacity="0.9" />
      <rect x="6"  y="4"  width="2.5" height="12" rx="1.25" fill="white" fillOpacity="0.65" />
      <rect x="10" y="6"  width="2.5" height="8"  rx="1.25" fill="white" fillOpacity="0.45" />
      <rect x="14" y="9"  width="2.5" height="5"  rx="1.25" fill="white" fillOpacity="0.28" />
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
      <span
        className={[
          "shrink-0 transition-colors duration-100",
          active ? "text-zinc-300" : "text-zinc-700",
        ].join(" ")}
      >
        {icon}
      </span>
      <span className="font-medium tracking-tight flex-1">{label}</span>
      {badge !== undefined && badge > 0 && (
        <span className="text-[10px] font-medium tabular-nums text-zinc-600 bg-zinc-900 px-1.5 py-0.5 rounded-full">
          {badge}
        </span>
      )}
      {active && !badge && (
        <span className="ml-auto h-1.5 w-1.5 rounded-full bg-zinc-500" />
      )}
    </div>
  );
}

interface SidebarProps {
  activeView: ActiveView;
  onViewChange: (view: ActiveView) => void;
}

export function Sidebar({ activeView, onViewChange }: SidebarProps) {
  const recentCount = useAppStore((s) => s.recentTracks.length);
  const libraryCount = useAppStore((s) => s.libraryTracks.length);

  return (
    <aside className="relative z-10 hidden w-64 shrink-0 flex-col rounded-xl border border-zinc-800/60 bg-black/50 backdrop-blur-md md:flex">
      {/* Header */}
      <div className="px-5 pt-7 pb-6">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900">
            <IconLogoMark />
          </div>
          <div>
            <h1 className="text-sm font-semibold tracking-tight text-white leading-none">
              MusicApp
            </h1>
            <p className="mt-0.5 text-[11px] text-zinc-600 leading-none">
              Local Player
            </p>
          </div>
        </div>
      </div>

      {/* Divider */}
      <div className="mx-5 border-t border-zinc-800/60" />

      {/* Navigation */}
      <nav className="flex-1 px-3 pt-5 pb-4 space-y-0.5">
        <p className="mb-2 px-3 text-[10px] font-medium uppercase tracking-widest text-zinc-700">
          Browse
        </p>
        <NavItem
          icon={<IconLibrary />}
          label="Library"
          badge={libraryCount > 0 ? libraryCount : undefined}
          active={activeView === "library"}
          onClick={() => onViewChange("library")}
        />
        <NavItem
          icon={<IconQueue />}
          label="Queue"
          active={activeView === "queue"}
          onClick={() => onViewChange("queue")}
        />
        <NavItem
          icon={<IconClock />}
          label="Recently played"
          badge={recentCount > 0 ? recentCount : undefined}
          active={activeView === "recents"}
          onClick={() => onViewChange("recents")}
        />
        <NavItem
          icon={<IconDownload />}
          label="YouTube Download"
          active={activeView === "download"}
          onClick={() => onViewChange("download")}
        />
      </nav>

      {/* Footer */}
      <div className="px-5 pb-6 pt-4 border-t border-zinc-800/40">
        <p className="text-[10px] text-zinc-700 tracking-wide">
          v0.1.0 &mdash; alpha
        </p>
      </div>
    </aside>
  );
}
