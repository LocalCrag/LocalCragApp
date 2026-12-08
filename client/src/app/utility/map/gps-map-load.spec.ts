import { isUnreachableMapStyle } from './gps-map-load';

describe('isUnreachableMapStyle', () => {
  it('treats a failed style request as unreachable', () => {
    expect(
      isUnreachableMapStyle({ message: 'Failed to fetch', status: 0 }),
    ).toBe(true);
    expect(
      isUnreachableMapStyle({
        status: 404,
        url: 'https://tiles.example/style.json',
        message: 'Not Found',
      }),
    ).toBe(true);
  });

  it('ignores sprite and glyph failures', () => {
    expect(
      isUnreachableMapStyle({
        status: 404,
        url: 'https://tiles.example/sprite.png',
        message: 'Not Found',
      }),
    ).toBe(false);
    expect(isUnreachableMapStyle(null)).toBe(false);
  });
});
