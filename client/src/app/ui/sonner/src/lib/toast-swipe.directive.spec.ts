import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { toast, toastState } from '@spartan-ng/brain/sonner';
import { ToastSwipeDirective } from './toast-swipe.directive';
import {
  findToastId,
  shouldDismissToast,
  toastSwipeDismissDistance,
} from './toast-swipe';

@Component({
  hostDirectives: [ToastSwipeDirective],
  template: `
    <ol data-sonner-toaster data-y-position="bottom" data-x-position="right">
      <li data-sonner-toast data-index="0" data-dismissible="true">
        Saved
        <button type="button">Undo</button>
      </li>
      <li data-sonner-toast data-index="1" data-dismissible="false">Keep</li>
    </ol>
  `,
})
class HostComponent {}

function stubMatchMedia(matches: (query: string) => boolean): void {
  vi.stubGlobal(
    'matchMedia',
    (query: string) =>
      ({
        matches: matches(query),
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );
}

function pointer(type: string, init: PointerEventInit): PointerEvent {
  return new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    ...init,
  });
}

describe('toast swipe', () => {
  afterEach(() => {
    toastState.reset();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('dismisses past the distance threshold and on a fast flick', () => {
    expect(toastSwipeDismissDistance(300)).toBeCloseTo(102);
    expect(shouldDismissToast(120, 400, 300)).toBe(true);
    expect(shouldDismissToast(20, 400, 300)).toBe(false);
    expect(shouldDismissToast(36, 40, 300)).toBe(true);
  });

  it('maps a rendered toast to the id in that toaster', () => {
    document.body.innerHTML = `
      <ol data-sonner-toaster data-y-position="bottom" data-x-position="right">
        <li id="front" data-sonner-toast data-index="0"></li>
      </ol>
      <ol data-sonner-toaster data-y-position="top" data-x-position="left">
        <li id="other" data-sonner-toast data-index="0"></li>
      </ol>
    `;
    const front = document.getElementById('front') as HTMLElement;
    const other = document.getElementById('other') as HTMLElement;
    const toasts = [{ id: 4 }, { id: 'pinned', position: 'top-left' }];

    expect(findToastId(front, toasts)).toBe(4);
    expect(findToastId(other, toasts)).toBe('pinned');
    document.body.innerHTML = '';
  });

  describe('ToastSwipeDirective', () => {
    let fixture: ComponentFixture<HostComponent>;
    let now = 0;

    beforeEach(() => {
      now = 0;
      vi.spyOn(performance, 'now').mockImplementation(() => now);
      stubMatchMedia((query) => query === '(max-width: 600px)');
      TestBed.configureTestingModule({
        imports: [HostComponent],
      });
      fixture = TestBed.createComponent(HostComponent);
      fixture.detectChanges();
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
        width: 300,
        height: 48,
        top: 0,
        left: 0,
        right: 300,
        bottom: 48,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      } as DOMRect);
    });

    function toastAt(index: number): HTMLElement {
      return fixture.nativeElement.querySelectorAll('[data-sonner-toast]')[
        index
      ] as HTMLElement;
    }

    function swipe(el: HTMLElement, fromX: number, toX: number, y = 20): void {
      el.dispatchEvent(
        pointer('pointerdown', {
          clientX: fromX,
          clientY: y,
          pointerType: 'touch',
        }),
      );
      now += 250;
      el.dispatchEvent(
        pointer('pointermove', {
          clientX: toX,
          clientY: y,
          pointerType: 'touch',
        }),
      );
      el.dispatchEvent(
        pointer('pointerup', {
          clientX: toX,
          clientY: y,
          pointerType: 'touch',
        }),
      );
    }

    it('swipes a touch toast off to the side and dismisses it', async () => {
      toast.success('Saved');
      const el = toastAt(0);

      swipe(el, 40, 180);

      expect(el.classList.contains('lc-toast-swipe-out')).toBe(true);
      expect(el.style.getPropertyValue('--swipe-x-end')).toBe('110%');
      await vi.waitUntil(() => toastState.toasts().length === 0);
    });

    it('snaps back when the swipe is too short', () => {
      toast.success('Saved');
      const el = toastAt(0);

      swipe(el, 40, 70);

      expect(el.classList.contains('lc-toast-swiping')).toBe(false);
      expect(el.classList.contains('lc-toast-swipe-out')).toBe(false);
      expect(toastState.toasts()).toHaveLength(1);
    });

    it('leaves a vertical drag to the built-in swipe', () => {
      toast.success('Saved');
      const el = toastAt(0);

      el.dispatchEvent(
        pointer('pointerdown', {
          clientX: 40,
          clientY: 20,
          pointerType: 'touch',
        }),
      );
      el.dispatchEvent(
        pointer('pointermove', {
          clientX: 42,
          clientY: 80,
          pointerType: 'touch',
        }),
      );

      expect(el.classList.contains('lc-toast-swiping')).toBe(false);
    });

    it('does not swipe from a button or a toast that cannot be dismissed', () => {
      toast.success('Saved');
      toast.info('Keep');
      const button = toastAt(0).querySelector('button') as HTMLButtonElement;

      swipe(button, 10, 200);
      swipe(toastAt(1), 10, 200);

      expect(toastState.toasts()).toHaveLength(2);
      expect(
        fixture.nativeElement.querySelector('.lc-toast-swipe-out'),
      ).toBeNull();
    });

    it('ignores a mouse drag on a wide screen', () => {
      stubMatchMedia(() => false);
      toast.success('Saved');
      const el = toastAt(0);

      el.dispatchEvent(
        pointer('pointerdown', {
          clientX: 40,
          clientY: 20,
          pointerType: 'mouse',
          button: 0,
        }),
      );
      el.dispatchEvent(
        pointer('pointermove', {
          clientX: 200,
          clientY: 20,
          pointerType: 'mouse',
        }),
      );

      expect(el.classList.contains('lc-toast-swiping')).toBe(false);
    });

    it('dismisses immediately when motion is reduced', () => {
      stubMatchMedia(
        (query) =>
          query === '(max-width: 600px)' ||
          query === '(prefers-reduced-motion: reduce)',
      );
      toast.success('Saved');

      swipe(toastAt(0), 20, 200);

      expect(toastState.toasts()).toHaveLength(0);
    });
  });
});
