import {
  computeFocusFrameRect,
  imageFocusBackgroundStyles,
  normalizeImageFocusY,
  PAGE_TITLE_ASPECT,
} from './image-focus';

/**
 * What the browser shows for `background-size: cover` with
 * `background-position: center <y>%` in a box of the page title aspect:
 * the visible slice of the image, as top and height in percent of the image.
 */
function bannerSlice(imageWidth: number, imageHeight: number, focusY: number) {
  const position = imageFocusBackgroundStyles(focusY)['background-position'];
  const percent = Number(/^center (.+)%$/.exec(position)[1]) / 100;
  const visibleHeight = Math.min(
    1,
    imageWidth / imageHeight / PAGE_TITLE_ASPECT,
  );
  return {
    top: percent * (1 - visibleHeight) * 100,
    height: visibleHeight * 100,
  };
}

describe('computeFocusFrameRect', () => {
  it.each([
    [1000, 1000],
    [1000, 1500],
    [1600, 900],
  ])(
    'frames the slice the banner shows for a %dx%d image',
    (imageWidth, imageHeight) => {
      for (const focusY of [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1]) {
        const frame = computeFocusFrameRect(imageWidth, imageHeight, focusY);
        const slice = bannerSlice(imageWidth, imageHeight, focusY);
        expect(frame.top).toBeCloseTo(slice.top, 6);
        expect(frame.height).toBeCloseTo(slice.height, 6);
        expect(frame.left).toBe(0);
        expect(frame.width).toBe(100);
      }
    },
  );

  it('starts a square image with focus 0.25 at one sixth', () => {
    expect(computeFocusFrameRect(1000, 1000, 0.25).top).toBeCloseTo(16.667, 2);
  });

  it('keeps the focus point inside the frame', () => {
    const frame = computeFocusFrameRect(1000, 1500, 0.9);
    expect(frame.top).toBeLessThan(90);
    expect(frame.top + frame.height).toBeGreaterThan(90);
  });

  it('centres the frame horizontally for images wider than the banner', () => {
    const frame = computeFocusFrameRect(4000, 1000, 0.8);
    expect(frame).toEqual({ top: 0, left: 12.5, width: 75, height: 100 });
  });

  it('clamps the focus', () => {
    expect(computeFocusFrameRect(1000, 1000, -1).top).toBe(0);
    expect(computeFocusFrameRect(1000, 1000, 2).top).toBeCloseTo(66.667, 2);
  });
});

describe('normalizeImageFocusY', () => {
  it('stores the default as null and clamps the rest', () => {
    expect(normalizeImageFocusY(0.5)).toBeNull();
    expect(normalizeImageFocusY(null)).toBeNull();
    expect(normalizeImageFocusY(1.4)).toBe(1);
  });
});
