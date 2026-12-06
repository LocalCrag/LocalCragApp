import { bindMapLongPress } from './bind-map-long-press';

describe('bindMapLongPress', () => {
  let target: HTMLElement;
  let unbind: (() => void) | undefined;

  beforeEach(() => {
    vi.useFakeTimers();
    target = document.createElement('div');
    document.body.appendChild(target);
  });

  afterEach(() => {
    unbind?.();
    target.remove();
    vi.useRealTimers();
  });

  function fire(
    type: string,
    touches: { clientX: number; clientY: number }[],
  ): void {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'touches', { value: touches });
    target.dispatchEvent(event);
  }

  it('opens at the touch point after a still hold', () => {
    const opened: { clientX: number; clientY: number }[] = [];
    unbind = bindMapLongPress(target, (point) => opened.push(point));

    fire('touchstart', [{ clientX: 40, clientY: 80 }]);
    vi.advanceTimersByTime(499);
    expect(opened).toEqual([]);

    vi.advanceTimersByTime(1);
    expect(opened).toEqual([{ clientX: 40, clientY: 80 }]);
  });

  it('cancels when the finger moves or lifts early', () => {
    const opened: unknown[] = [];
    unbind = bindMapLongPress(target, (point) => opened.push(point));

    fire('touchstart', [{ clientX: 10, clientY: 10 }]);
    fire('touchmove', [{ clientX: 30, clientY: 10 }]);
    vi.advanceTimersByTime(500);
    expect(opened).toEqual([]);

    fire('touchstart', [{ clientX: 10, clientY: 10 }]);
    fire('touchend', []);
    vi.advanceTimersByTime(500);
    expect(opened).toEqual([]);
  });

  it('swallows the click that follows the hold', () => {
    unbind = bindMapLongPress(target, () => undefined);
    fire('touchstart', [{ clientX: 12, clientY: 18 }]);
    vi.advanceTimersByTime(500);

    let bubbled = false;
    const onBubble = () => {
      bubbled = true;
    };
    document.addEventListener('click', onBubble);
    fire('touchend', []);
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    target.dispatchEvent(click);
    document.removeEventListener('click', onBubble);

    expect(click.defaultPrevented).toBe(true);
    expect(bubbled).toBe(false);
  });
});
