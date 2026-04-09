export function localPathToFileUri(localPath: string): string {
  const normalizedPath = localPath.replace(/\\/g, "/");
  const trimmedPath = normalizedPath.startsWith("/")
    ? normalizedPath.slice(1)
    : normalizedPath;
  return `file:///${encodeURI(trimmedPath)}`;
}
