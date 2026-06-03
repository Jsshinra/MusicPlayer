export function localPathToFileUri(localPath: string): string {
  const normalized = localPath.replace(/\\/g, "/");

  // Windows: C:/Users/... → file:///C:/Users/...
  if (/^[a-zA-Z]:\//.test(normalized)) {
    const [drive, ...rest] = normalized.split("/");
    const encoded = rest.map((s) => encodeURIComponent(s)).join("/");
    return `file:///${drive}/${encoded}`;
  }

  // Mac/Linux: /home/... → file:///home/...
  const encoded = normalized.split("/").filter(Boolean).map((s) => encodeURIComponent(s)).join("/");
  return `file:///${encoded}`;
}
