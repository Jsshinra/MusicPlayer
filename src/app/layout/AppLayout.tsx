import { useAppStore } from "../store/useAppStore";


export default function AppLayout() {
  const currentTrack = useAppStore((state) => state.currentTrack);
  const playbackState = useAppStore((state) => state.playbackState);

  return (
    <div className="flex h-screen bg-neutral-900 text-white font-sans overflow-hidden">
      {/* Sidebar */}
      <aside className="w-64 bg-black flex flex-col p-6 border-r border-neutral-800">
        <div className="mb-8">
          <h1 className="text-2xl font-bold tracking-tight text-white">MusicApp</h1>
        </div>
        <nav className="flex-1 space-y-4">
          <a href="#" className="block text-gray-300 hover:text-white transition-colors font-medium">Home</a>
          <a href="#" className="block text-gray-300 hover:text-white transition-colors font-medium">Search</a>
          <a href="#" className="block text-gray-300 hover:text-white transition-colors font-medium">Your Library</a>
        </nav>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col">
        {/* Main Header / Content */}
        <main className="flex-1 p-8 bg-gradient-to-b from-neutral-800 to-neutral-900 overflow-y-auto">
          <h2 className="text-3xl font-bold mb-6">Welcome back</h2>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {/* Placeholder items */}
            {[1, 2, 3, 4].map((item) => (
              <div key={item} className="bg-neutral-800 p-4 rounded-md hover:bg-neutral-700 transition-colors cursor-pointer group">
                <div className="bg-neutral-700 aspect-square rounded-md mb-4 shadow-lg group-hover:shadow-xl"></div>
                <h3 className="font-semibold text-white truncate">Playlist {item}</h3>
                <p className="text-sm text-gray-400 truncate">By User</p>
              </div>
            ))}
          </div>
        </main>

        {/* Player Bar (Bottom) */}
        <footer className="h-24 bg-neutral-950 border-t border-neutral-800 px-4 flex items-center justify-between">
          <div className="flex items-center w-1/3">
            {currentTrack ? (
              <>
                <div className="w-14 h-14 bg-neutral-800 rounded shadow-md mr-4" />
                <div>
                  <div className="text-sm text-white font-medium hover:underline cursor-pointer">
                    {currentTrack.title}
                  </div>
                  <div className="text-xs text-gray-400 hover:text-white hover:underline cursor-pointer">
                    {currentTrack.artist}
                  </div>
                </div>
              </>
            ) : (
              <div className="text-sm text-gray-500">No track playing</div>
            )}
          </div>

          <div className="flex flex-col items-center flex-1 max-w-lg">
            <div className="flex items-center gap-6 mb-2">
              <button className="text-gray-400 hover:text-white text-xl">⏮</button>
              <button className="w-8 h-8 rounded-full bg-white text-black flex items-center justify-center hover:scale-105 transition-transform">
                {playbackState === "playing" ? "⏸" : "▶"}
              </button>
              <button className="text-gray-400 hover:text-white text-xl">⏭</button>
            </div>
            <div className="w-full flex items-center gap-2">
              <span className="text-xs text-gray-400">0:00</span>
              <div className="h-1 bg-neutral-600 rounded-full flex-1 hover:bg-neutral-500 group">
                <div className="w-0 bg-white h-full rounded-full group-hover:bg-green-500"></div>
              </div>
              <span className="text-xs text-gray-400">0:00</span>
            </div>
          </div>

          <div className="flex items-center justify-end w-1/3 gap-3">
             <button className="text-gray-400 hover:text-white text-xl">🔊</button>
             <div className="w-24 h-1 bg-neutral-600 rounded-full hover:bg-neutral-500 group">
                <div className="w-full bg-white h-full rounded-full group-hover:bg-green-500"></div>
             </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
