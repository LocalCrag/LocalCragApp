/**
 * Document-level mouse drag listeners.
 * Prefer these over MapLibre canvas-only listeners so a drag continues outside the map.
 *
 * @returns cancel function that removes both listeners
 */
export function startDocumentDrag(handlers: {
  onMove: (event: MouseEvent) => void;
  onUp: () => void;
}): () => void {
  const onMove = (event: MouseEvent) => handlers.onMove(event);
  const onUp = () => {
    cancel();
    handlers.onUp();
  };
  window.addEventListener('mousemove', onMove, { passive: true });
  window.addEventListener('mouseup', onUp);
  const cancel = () => {
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseup', onUp);
  };
  return cancel;
}
