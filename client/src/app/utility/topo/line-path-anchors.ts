/** Outdoor line paths need a segment. Gym paths may be a single anchor. */
const MIN_OUTDOOR_LINE_PATH_COORDINATES = 4;
const MIN_GYM_LINE_PATH_COORDINATES = 2;

/**
 * Coordinate count required before a path can be saved.
 * Each anchor is an x/y pair.
 */
export function minLinePathCoordinates(gymMode: boolean): number {
  return gymMode
    ? MIN_GYM_LINE_PATH_COORDINATES
    : MIN_OUTDOOR_LINE_PATH_COORDINATES;
}

/** True when the path is one x/y anchor and nothing else. */
export function isSingleAnchorLinePath(
  path: number[] | null | undefined,
): boolean {
  return Array.isArray(path) && path.length === MIN_GYM_LINE_PATH_COORDINATES;
}

/**
 * A saved path. Gym mode keeps a single anchor; outdoor mode still needs two.
 */
export function isPersistedLinePath(
  path: number[] | null | undefined,
  gymMode: boolean,
): boolean {
  return Array.isArray(path) && path.length >= minLinePathCoordinates(gymMode);
}

/**
 * A single anchor does not draw a line. A line is drawn once there is a segment.
 */
export function linePathShowsCanvasPath(
  path: number[] | null | undefined,
): boolean {
  return (
    Array.isArray(path) && path.length >= MIN_OUTDOOR_LINE_PATH_COORDINATES
  );
}

/**
 * Text inside a line's color square.
 * A single anchor stays a blank square unless the view shows line numbers.
 * Longer paths keep the number they were given.
 */
export function linePathBadgeText(
  path: number[] | null | undefined,
  numberText: string,
  showNumber: boolean,
): string {
  if (isSingleAnchorLinePath(path) && !showNumber) {
    return '';
  }
  return numberText;
}
