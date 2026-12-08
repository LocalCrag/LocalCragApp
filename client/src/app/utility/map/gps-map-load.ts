/** How long to wait for a GPS picker map before showing the accuracy text. */
export const GPS_PICKER_MAP_LOAD_TIMEOUT_MS = 8_000;

export interface MapStyleLoadError {
  message?: string;
  status?: number;
  url?: string;
}

/**
 * True when the map style itself cannot be fetched.
 * Tile errors carry a source id and are handled separately.
 * Sprite and glyph failures are ignored so a usable base map still shows.
 */
export function isUnreachableMapStyle(
  error?: MapStyleLoadError | null,
): boolean {
  if (!error) {
    return false;
  }
  const text = `${error.message ?? ''} ${error.url ?? ''}`.toLowerCase();
  if (/sprite|glyph|image/.test(text)) {
    return false;
  }
  if (error.status === 0) {
    return true;
  }
  if (/failed to fetch|networkerror|load failed|offline|ajaxerror/.test(text)) {
    return true;
  }
  return error.status != null && error.status >= 400;
}
