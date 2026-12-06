const LONG_PRESS_MS = 500;
const MOVE_TOLERANCE_PX = 8;
const CLICK_SWALLOW_MS = 500;

/**
 * MapLibre only forwards `contextmenu` after a mouse button press. A finger
 * hold never does that, and listening for the menu makes MapLibre cancel the
 * browser menu too. This opens the same menu from the hold itself.
 *
 * The click that follows the finger lifting is swallowed, otherwise it lands
 * on the menu (or on the map) and closes it immediately.
 */
export function bindMapLongPress(
  target: HTMLElement,
  onLongPress: (point: { clientX: number; clientY: number }) => void,
): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let origin: { x: number; y: number } | null = null;
  let releaseSwallow: (() => void) | null = null;

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    origin = null;
  };

  const onStart = (event: TouchEvent) => {
    if (event.touches.length !== 1) {
      clearTimer();
      return;
    }
    const touch = event.touches[0];
    origin = { x: touch.clientX, y: touch.clientY };
    timer = setTimeout(() => {
      timer = null;
      const point = origin;
      origin = null;
      if (!point) {
        return;
      }
      releaseSwallow?.();
      releaseSwallow = swallowClickAfterRelease();
      onLongPress({ clientX: point.x, clientY: point.y });
    }, LONG_PRESS_MS);
  };

  const onMove = (event: TouchEvent) => {
    if (!origin || timer === null) {
      return;
    }
    const touch = event.touches[0];
    if (
      event.touches.length !== 1 ||
      !touch ||
      Math.hypot(touch.clientX - origin.x, touch.clientY - origin.y) >
        MOVE_TOLERANCE_PX
    ) {
      clearTimer();
    }
  };

  target.addEventListener('touchstart', onStart, { passive: true });
  target.addEventListener('touchmove', onMove, { passive: true });
  target.addEventListener('touchend', clearTimer);
  target.addEventListener('touchcancel', clearTimer);

  return () => {
    clearTimer();
    releaseSwallow?.();
    releaseSwallow = null;
    target.removeEventListener('touchstart', onStart);
    target.removeEventListener('touchmove', onMove);
    target.removeEventListener('touchend', clearTimer);
    target.removeEventListener('touchcancel', clearTimer);
  };
}

function swallowClickAfterRelease(): () => void {
  let released = false;
  let releaseTimer: ReturnType<typeof setTimeout> | null = null;
  const stopClick = (event: Event) => {
    if (!released) {
      return;
    }
    disarm();
    event.preventDefault();
    event.stopPropagation();
  };
  const onRelease = () => {
    released = true;
    document.removeEventListener('pointerup', onRelease, true);
    document.removeEventListener('touchend', onRelease, true);
    releaseTimer = setTimeout(disarm, CLICK_SWALLOW_MS);
  };
  const disarm = () => {
    if (releaseTimer !== null) {
      clearTimeout(releaseTimer);
      releaseTimer = null;
    }
    document.removeEventListener('click', stopClick, true);
    document.removeEventListener('pointerup', onRelease, true);
    document.removeEventListener('touchend', onRelease, true);
  };
  document.addEventListener('click', stopClick, true);
  document.addEventListener('pointerup', onRelease, true);
  document.addEventListener('touchend', onRelease, true);
  return disarm;
}
