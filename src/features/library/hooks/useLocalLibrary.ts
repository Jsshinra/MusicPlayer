import { ChangeEvent, useCallback } from "react";
import { useAppStore } from "../../../app/store/useAppStore";
import { playerOrchestrator } from "../../../core/player/player-orchestrator";
import { Track } from "../../../shared/types/music";
import { mapFilesToLocalTracks } from "../model/local-library-mapper";

interface UseLocalLibraryResult {
  tracks: Track[];
  importFiles: (files: FileList | null) => void;
  onFileInputChange: (event: ChangeEvent<HTMLInputElement>) => void;
  playTrackFromLibrary: (track: Track) => Promise<void>;
}

export function useLocalLibrary(): UseLocalLibraryResult {
  const tracks = useAppStore((state) => state.libraryTracks);
  const appendLibraryTracks = useAppStore((state) => state.appendLibraryTracks);

  const importFiles = useCallback(
    (files: FileList | null) => {
      if (!files || files.length === 0) {
        return;
      }

      const mappedTracks = mapFilesToLocalTracks(Array.from(files));
      if (mappedTracks.length > 0) {
        appendLibraryTracks(mappedTracks);
      }
    },
    [appendLibraryTracks]
  );

  const onFileInputChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      importFiles(event.currentTarget.files);
      event.currentTarget.value = "";
    },
    [importFiles]
  );

  const playTrackFromLibrary = useCallback(
    async (track: Track) => {
      await playerOrchestrator.playFromQueue(track, tracks);
    },
    [tracks]
  );

  return {
    tracks,
    importFiles,
    onFileInputChange,
    playTrackFromLibrary,
  };
}
