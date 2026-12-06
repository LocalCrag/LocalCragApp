import { DestroyRef, Directive, ElementRef, inject } from '@angular/core';
import { toast, toastState } from '@spartan-ng/brain/sonner';
import {
  TOAST_SWIPE_LOCK_PX,
  TOAST_SWIPE_OUT_MS,
  findToastId,
  isHorizontalToastSwipeEnabled,
  shouldDismissToast,
  swipeAxis,
} from './toast-swipe';

interface ToastSwipeSession {
  pointerId: number;
  toastEl: HTMLElement;
  toastId: number | string;
  startX: number;
  startY: number;
  startTime: number;
  axis: 'x' | 'y' | null;
  deltaX: number;
}

/**
 * Dismisses a toast with a sideways swipe on touch screens and narrow layouts.
 *
 * The bundled toaster only follows a vertical swipe, and it drops the gesture
 * once the finger moves sideways. On mobile the toast stretches across the
 * screen, so that sideways movement is the natural way to clear it.
 */
@Directive({
  selector: 'hlm-toaster',
})
export class ToastSwipeDirective {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private session: ToastSwipeSession | null = null;
  private suppressClickUntil = 0;

  constructor() {
    const el = this.host.nativeElement;
    // Capture runs before the toaster's own pointer handlers, which cancel
    // any gesture that is not a vertical swipe.
    const options: AddEventListenerOptions = { capture: true };
    const onPointerDown = (event: Event): void =>
      this.onPointerDown(event as PointerEvent);
    const onPointerMove = (event: Event): void =>
      this.onPointerMove(event as PointerEvent);
    const onPointerUp = (event: Event): void =>
      this.onPointerUp(event as PointerEvent);
    const onPointerCancel = (event: Event): void =>
      this.onPointerCancel(event as PointerEvent);
    const onClick = (event: Event): void => this.onClick(event);
    el.addEventListener('pointerdown', onPointerDown, options);
    el.addEventListener('pointermove', onPointerMove, options);
    el.addEventListener('pointerup', onPointerUp, options);
    el.addEventListener('pointercancel', onPointerCancel, options);
    el.addEventListener('click', onClick, options);

    inject(DestroyRef).onDestroy(() => {
      el.removeEventListener('pointerdown', onPointerDown, options);
      el.removeEventListener('pointermove', onPointerMove, options);
      el.removeEventListener('pointerup', onPointerUp, options);
      el.removeEventListener('pointercancel', onPointerCancel, options);
      el.removeEventListener('click', onClick, options);
      if (this.session) {
        this.clearSwipe(this.session.toastEl);
      }
    });
  }

  onPointerDown(event: PointerEvent): void {
    if (!isHorizontalToastSwipeEnabled(event)) {
      return;
    }
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }
    const target = event.target instanceof Element ? event.target : null;
    const toastEl = target?.closest('[data-sonner-toast]');
    if (!(toastEl instanceof HTMLElement)) {
      return;
    }
    if (
      toastEl.getAttribute('data-dismissible') === 'false' ||
      toastEl.classList.contains('lc-toast-swipe-out')
    ) {
      return;
    }
    if (target?.closest('button, a, input, textarea, select, label')) {
      return;
    }
    const toastId = findToastId(toastEl, toastState.toasts());
    if (toastId === undefined) {
      return;
    }
    this.session = {
      pointerId: event.pointerId,
      toastEl,
      toastId,
      startX: event.clientX,
      startY: event.clientY,
      startTime: performance.now(),
      axis: null,
      deltaX: 0,
    };
  }

  onPointerMove(event: PointerEvent): void {
    const session = this.session;
    if (!session || event.pointerId !== session.pointerId) {
      return;
    }
    const deltaX = event.clientX - session.startX;
    const deltaY = event.clientY - session.startY;
    session.axis = swipeAxis(deltaX, deltaY, session.axis);
    session.deltaX = deltaX;
    if (session.axis !== 'x') {
      return;
    }
    // Keep the built-in handler from treating this as a failed vertical swipe.
    event.stopPropagation();
    const distance = Math.abs(deltaX);
    session.toastEl.classList.add('lc-toast-swiping');
    session.toastEl.style.setProperty('--swipe-x', `${deltaX}px`);
    session.toastEl.style.setProperty(
      '--swipe-opacity',
      String(Math.max(0.35, 1 - distance / 320)),
    );
  }

  onPointerUp(event: PointerEvent): void {
    this.finish(event, true);
  }

  onPointerCancel(event: PointerEvent): void {
    this.finish(event, false);
  }

  onClick(event: Event): void {
    if (performance.now() > this.suppressClickUntil) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  private finish(event: PointerEvent, allowDismiss: boolean): void {
    const session = this.session;
    if (!session || event.pointerId !== session.pointerId) {
      return;
    }
    this.session = null;
    if (session.axis !== 'x') {
      return;
    }
    if (Math.abs(session.deltaX) > TOAST_SWIPE_LOCK_PX) {
      this.suppressClickUntil = performance.now() + 400;
    }
    const elapsed = performance.now() - session.startTime;
    const width = session.toastEl.getBoundingClientRect().width;
    if (
      allowDismiss &&
      shouldDismissToast(session.deltaX, elapsed, width) &&
      session.toastEl.isConnected
    ) {
      this.dismiss(session);
      return;
    }
    this.snapBack(session.toastEl);
  }

  private dismiss(session: ToastSwipeSession): void {
    const direction = session.deltaX >= 0 ? 1 : -1;
    session.toastEl.style.setProperty('--swipe-x-end', `${direction * 110}%`);
    session.toastEl.classList.remove('lc-toast-swiping');
    session.toastEl.classList.add('lc-toast-swipe-out');
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      toast.dismiss(session.toastId);
      return;
    }
    const id = session.toastId;
    window.setTimeout(() => toast.dismiss(id), TOAST_SWIPE_OUT_MS);
  }

  private snapBack(toastEl: HTMLElement): void {
    const reduceMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    if (!reduceMotion) {
      toastEl.classList.add('lc-toast-swipe-snap');
      void toastEl.offsetWidth;
    }
    this.clearSwipe(toastEl);
    if (reduceMotion) {
      return;
    }
    const clearSnap = (): void => {
      toastEl.classList.remove('lc-toast-swipe-snap');
      toastEl.removeEventListener('transitionend', clearSnap);
    };
    toastEl.addEventListener('transitionend', clearSnap);
    window.setTimeout(clearSnap, TOAST_SWIPE_OUT_MS + 40);
  }

  private clearSwipe(toastEl: HTMLElement): void {
    toastEl.classList.remove('lc-toast-swiping');
    toastEl.style.removeProperty('--swipe-x');
    toastEl.style.removeProperty('--swipe-opacity');
    toastEl.style.removeProperty('--swipe-x-end');
  }
}
