import { useCallback } from "react";
import { useAppStore } from "../../../app/store/useAppStore";
import { playerOrchestrator } from "../../../core/player/player-orchestrator";
import { Track } from "../../../shared/types/music";
import { localPathToFileUri } from "../../../shared/utils/local-file-uri";
import { mapFilesToLocalTracks } from "../model/local-library-mapper";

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
    artworkUrl: meta.artworkDataUrl,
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

  // Drag & drop: files already have .path in Electron, use existing mapper
  const importDroppedFiles = useCallback(async (files: File[]) => {
    if (files.length === 0) return;
    const mapped = await mapFilesToLocalTracks(files);
    if (mapped.length > 0) {
      appendLibraryTracks(mapped);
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
