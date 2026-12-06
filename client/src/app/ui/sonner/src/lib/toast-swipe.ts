/** Movement that locks the gesture to an axis, in pixels. */
export const TOAST_SWIPE_LOCK_PX = 10;

/** Fast flick that dismisses before the distance threshold, in pixels. */
export const TOAST_SWIPE_FLICK_MIN_PX = 28;

/** Flick speed that dismisses, in pixels per millisecond. */
export const TOAST_SWIPE_FLICK_VELOCITY = 0.55;

/** Exit animation length. Matches the CSS animation. */
export const TOAST_SWIPE_OUT_MS = 200;

/** Viewport where toasts stretch across the screen. Matches sonner. */
export const TOAST_MOBILE_QUERY = '(max-width: 600px)';

export interface SwipeToastRef {
  id: number | string;
  position?: string;
}

/**
 * Sideways swipe is for touch screens and for the full-width mobile layout.
 * A mouse on a wide screen keeps the built-in downward swipe.
 */
export function isHorizontalToastSwipeEnabled(event: PointerEvent): boolean {
  if (event.pointerType === 'touch' || event.pointerType === 'pen') {
    return true;
  }
  return window.matchMedia(TOAST_MOBILE_QUERY).matches;
}

export function swipeAxis(
  deltaX: number,
  deltaY: number,
  current: 'x' | 'y' | null,
): 'x' | 'y' | null {
  if (current) {
    return current;
  }
  if (
    Math.abs(deltaX) < TOAST_SWIPE_LOCK_PX &&
    Math.abs(deltaY) < TOAST_SWIPE_LOCK_PX
  ) {
    return null;
  }
  return Math.abs(deltaX) > Math.abs(deltaY) ? 'x' : 'y';
}

/** Distance the toast must travel before a slow swipe dismisses it. */
export function toastSwipeDismissDistance(toastWidth: number): number {
  if (toastWidth <= 0) {
    return 80;
  }
  return Math.min(140, Math.max(64, toastWidth * 0.34));
}

export function shouldDismissToast(
  deltaX: number,
  elapsedMs: number,
  toastWidth: number,
): boolean {
  const distance = Math.abs(deltaX);
  const velocity = distance / Math.max(elapsedMs, 1);
  return (
    distance >= toastSwipeDismissDistance(toastWidth) ||
    (distance >= TOAST_SWIPE_FLICK_MIN_PX &&
      velocity >= TOAST_SWIPE_FLICK_VELOCITY)
  );
}

/**
 * Maps a rendered toast back to the id Sonner stored.
 * Unpositioned toasts render in the first toaster, matching its filter.
 */
export function findToastId(
  toastEl: HTMLElement,
  toasts: readonly SwipeToastRef[],
): number | string | undefined {
  const index = Number(toastEl.getAttribute('data-index'));
  if (!Number.isInteger(index) || index < 0) {
    return undefined;
  }
  const toaster = toastEl.closest('[data-sonner-toaster]');
  if (!toaster) {
    return undefined;
  }
  const y = toaster.getAttribute('data-y-position');
  const x = toaster.getAttribute('data-x-position');
  const position = y && x ? `${y}-${x}` : undefined;
  const firstToaster = toastEl.ownerDocument.querySelector(
    '[data-sonner-toaster]',
  );
  const isFirst = firstToaster === toaster;
  const visible = toasts.filter((item) =>
    item.position ? item.position === position : isFirst,
  );
  return visible[index]?.id;
}
