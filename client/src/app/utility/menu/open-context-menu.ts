import { CdkContextMenuTrigger } from '@angular/cdk/menu';

/**
 * Opens a CDK context menu from the event that requested it.
 *
 * `CdkContextMenuTrigger.open()` does not receive that event, so the auxclick
 * a desktop right-click emits afterwards is treated as an outside click and the
 * menu closes immediately. `_openOnContextMenu` is what the trigger's own
 * listener uses, and it ignores that auxclick (and the click after Ctrl+click).
 */
export function openContextMenuAt(
  trigger: CdkContextMenuTrigger | undefined,
  event: MouseEvent,
  point: { x: number; y: number } = {
    x: event.clientX,
    y: event.clientY,
  },
): void {
  if (!trigger) {
    return;
  }
  // Repositioning an open menu does not arm the auxclick ignore again.
  // Close first so this gesture is the one that opened the menu.
  if (trigger.isOpen()) {
    trigger.close();
  }
  trigger._openOnContextMenu(contextMenuEventAt(event, point));
}

/**
 * Context menus are opened from a mouse event. A long-press only has a touch,
 * so the point is copied onto a mouse event the trigger can place.
 */
export function menuMouseEventFrom(event: Event): MouseEvent {
  if (event instanceof MouseEvent) {
    return event;
  }
  const withTouches = event as Event & {
    touches?: ArrayLike<{ clientX: number; clientY: number }>;
    changedTouches?: ArrayLike<{ clientX: number; clientY: number }>;
  };
  const touch = withTouches.touches?.[0] ?? withTouches.changedTouches?.[0];
  return new MouseEvent('contextmenu', {
    bubbles: false,
    cancelable: true,
    clientX: touch?.clientX ?? 0,
    clientY: touch?.clientY ?? 0,
  });
}

function contextMenuEventAt(
  event: MouseEvent,
  point: { x: number; y: number },
): MouseEvent {
  if (event.clientX === point.x && event.clientY === point.y) {
    return event;
  }
  return new MouseEvent('contextmenu', {
    bubbles: false,
    cancelable: true,
    clientX: point.x,
    clientY: point.y,
    button: event.button,
    buttons: event.buttons,
    ctrlKey: event.ctrlKey,
    shiftKey: event.shiftKey,
    altKey: event.altKey,
    metaKey: event.metaKey,
  });
}
