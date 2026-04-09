import { Track } from "../../../shared/types/music";
import { localPathToFileUri } from "../../../shared/utils/local-file-uri";

const SUPPORTED_AUDIO_EXTENSIONS = new Set([
  "mp3",
  "wav",
  "ogg",
  "m4a",
  "flac",
  "aac",
  "webm",
]);

function isAudioFile(file: File): boolean {
  if (file.type.startsWith("audio/")) {
    return true;
  }

  const extension = file.name.split(".").pop()?.toLowerCase();
  if (!extension) {
    return false;
  }

  return SUPPORTED_AUDIO_EXTENSIONS.has(extension);
}

function trackTitleFromFileName(fileName: string): string {
  const withoutExtension = fileName.replace(/\.[^/.]+$/, "");
  return withoutExtension.trim().length > 0 ? withoutExtension : fileName;
}

function mapFileToTrack(file: File, index: number): Track {
  const fileWithPath = file as File & { path?: string };
  const localPath = fileWithPath.path;
  const uri = localPath ? localPathToFileUri(localPath) : URL.createObjectURL(file);

  return {
    id: `local-${file.name}-${file.lastModified}-${index}`,
    source: "local",
    title: trackTitleFromFileName(file.name),
    artist: "Local File",
    durationMs: 0,
    uri,
    localPath,
  };
}

export function mapFilesToLocalTracks(files: File[]): Track[] {
  return files.filter(isAudioFile).map(mapFileToTrack);
}
