import type { ReactNode } from "react";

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
  active?: boolean;
  disabled?: boolean;
}

function NavItem({ icon, label, active = false, disabled = false }: NavItemProps) {
  return (
    <div
      role="button"
      aria-current={active ? "page" : undefined}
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

      <span className="font-medium tracking-tight">{label}</span>

      {active && (
        <span className="ml-auto h-1.5 w-1.5 rounded-full bg-zinc-500" />
      )}
    </div>
  );
}

export function Sidebar() {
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
        <NavItem icon={<IconLibrary />} label="Library" active />
        <NavItem icon={<IconQueue />} label="Queue" disabled />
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
