import { useCallback } from "react";
import { useAppStore } from "../../../app/store/useAppStore";
import { playerOrchestrator } from "../../../core/player/player-orchestrator";
import { Track } from "../../../shared/types/music";
import { localPathToFileUri } from "../../../shared/utils/local-file-uri";

interface UseLocalLibraryResult {
  tracks: Track[];
  pickAndImport: () => Promise<void>;
  importDroppedFiles: (files: File[]) => Promise<void>;
  playTrackFromLibrary: (track: Track) => Promise<void>;
  removeTrackFromLibrary: (track: Track) => Promise<void>;
}

function trackMetaToTrack(meta: TrackMeta): Track {
  return {
    id: `local-${meta.path}`,
    source: "local",
    title: meta.title,
    artist: meta.artist,
    album: meta.album,
    durationMs: meta.durationMs,
    uri: localPathToFileUri(meta.path),
    localPath: meta.path,
    artworkUrl: meta.artworkPath ? localPathToFileUri(meta.artworkPath) : undefined,
  };
}

export function useLocalLibrary(): UseLocalLibraryResult {
  const tracks = useAppStore((state) => state.libraryTracks);
  const appendLibraryTracks = useAppStore((state) => state.appendLibraryTracks);
  const setLibraryTracks = useAppStore((state) => state.setLibraryTracks);

  // Primary import: opens native file dialog, reads metadata in main process
  const pickAndImport = useCallback(async () => {
    const metas = await window.libraryAPI.pickFiles();
    if (metas.length > 0) {
      appendLibraryTracks(metas.map(trackMetaToTrack));
    }
  }, [appendLibraryTracks]);

  // Drag & drop: use the main-process handler (same path as pickFiles) so
  // IDs, artwork and localPath are generated consistently and persist correctly.
  const importDroppedFiles = useCallback(async (files: File[]) => {
    if (files.length === 0) return;

    const AUDIO_EXTS = new Set(["mp3", "wav", "ogg", "m4a", "flac", "aac", "webm"]);
    const isAudio = (f: File) => {
      if (f.type.startsWith("audio/")) return true;
      const ext = f.name.split(".").pop()?.toLowerCase();
      return ext ? AUDIO_EXTS.has(ext) : false;
    };

    const audioFiles = files.filter(isAudio);
    if (audioFiles.length === 0) return;

    const results = await Promise.allSettled(
      audioFiles.map(async (file) => {
        const path = (file as File & { path?: string }).path;
        if (!path) return null;
        const meta = await window.libraryAPI.importFromPath(path);
        const track: Track = {
          id: `local-${meta.path}`,
          source: "local",
          title: meta.title,
          artist: meta.artist,
          album: meta.album,
          durationMs: meta.durationMs,
          uri: localPathToFileUri(meta.path),
          localPath: meta.path,
          artworkUrl: meta.artworkPath ? localPathToFileUri(meta.artworkPath) : undefined,
        };
        return track;
      })
    );

    const tracks = results
      .filter((r): r is PromiseFulfilledResult<Track> => r.status === "fulfilled" && r.value !== null)
      .map((r) => r.value);

    if (tracks.length > 0) {
      appendLibraryTracks(tracks);
    }
  }, [appendLibraryTracks]);

  const playTrackFromLibrary = useCallback(
    async (track: Track) => {
      await playerOrchestrator.playFromQueue(track, tracks);
    },
    [tracks]
  );

  const removeTrackFromLibrary = useCallback(
    async (track: Track) => {
      const nextTracks = tracks.filter((item) => item.id !== track.id);
      setLibraryTracks(nextTracks);
      await playerOrchestrator.removeTrackFromQueue(track.id);

      if (track.uri.startsWith("blob:")) URL.revokeObjectURL(track.uri);
      if (track.artworkUrl?.startsWith("blob:")) URL.revokeObjectURL(track.artworkUrl);
    },
    [setLibraryTracks, tracks]
  );

  return {
    tracks,
    pickAndImport,
    importDroppedFiles,
    playTrackFromLibrary,
    removeTrackFromLibrary,
  };
}
