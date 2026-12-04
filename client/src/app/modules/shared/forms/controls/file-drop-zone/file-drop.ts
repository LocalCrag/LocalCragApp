const EXTENSIONS_FOR_MIME: Record<string, readonly string[]> = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/gif': ['.gif'],
  'image/bmp': ['.bmp'],
  'video/mp4': ['.mp4'],
  'video/webm': ['.webm'],
  'video/quicktime': ['.mov'],
  'video/ogg': ['.ogv', '.ogg'],
};

/**
 * Keeps dropped files that match an `accept` list. An empty list keeps every
 * file. A single-file picker returns the first match.
 * A file with no MIME type still matches when its extension maps to an
 * accepted type, which is how some desktops report a drag.
 */
export function filesMatchingAccept(
  files: readonly File[],
  accept: string,
  multiple: boolean,
): File[] {
  const tokens = accept
    .split(',')
    .map((token) => token.trim().toLowerCase())
    .filter((token) => token.length > 0);
  const matched = tokens.length
    ? files.filter((file) => tokens.some((token) => matchesToken(file, token)))
    : [...files];
  return multiple ? matched : matched.slice(0, 1);
}

function matchesToken(file: File, token: string): boolean {
  const type = file.type.toLowerCase();
  const name = file.name.toLowerCase();
  if (token.startsWith('.')) {
    return name.endsWith(token);
  }
  if (token.endsWith('/*')) {
    const prefix = token.slice(0, -1);
    if (type.startsWith(prefix)) {
      return true;
    }
    if (type) {
      return false;
    }
    return Object.entries(EXTENSIONS_FOR_MIME).some(
      ([mime, extensions]) =>
        mime.startsWith(prefix) &&
        extensions.some((extension) => name.endsWith(extension)),
    );
  }
  if (type === token) {
    return true;
  }
  if (type) {
    return false;
  }
  return (EXTENSIONS_FOR_MIME[token] ?? []).some((extension) =>
    name.endsWith(extension),
  );
}
