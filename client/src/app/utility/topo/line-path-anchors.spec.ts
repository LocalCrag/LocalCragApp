import {
  isPersistedLinePath,
  isSingleAnchorLinePath,
  linePathBadgeText,
  linePathShowsCanvasPath,
  minLinePathCoordinates,
} from './line-path-anchors';

describe('line path anchors', () => {
  it('requires two anchors outdoors and one in gym mode', () => {
    expect(minLinePathCoordinates(false)).toBe(4);
    expect(minLinePathCoordinates(true)).toBe(2);
  });

  it('treats a two-coordinate path as a single anchor', () => {
    expect(isSingleAnchorLinePath([10, 20])).toBe(true);
    expect(isSingleAnchorLinePath([10, 20, 30, 40])).toBe(false);
    expect(isSingleAnchorLinePath([])).toBe(false);
    expect(isSingleAnchorLinePath(null)).toBe(false);
  });

  it('saves a single anchor only in gym mode', () => {
    expect(isPersistedLinePath([10, 20], true)).toBe(true);
    expect(isPersistedLinePath([10, 20], false)).toBe(false);
    expect(isPersistedLinePath([10, 20, 30, 40], false)).toBe(true);
    expect(isPersistedLinePath([], true)).toBe(false);
  });

  it('draws a line only when the path has a segment', () => {
    expect(linePathShowsCanvasPath([10, 20])).toBe(false);
    expect(linePathShowsCanvasPath([10, 20, 30, 40])).toBe(true);
  });

  it('writes the number in a single-anchor square when line numbers are shown', () => {
    expect(linePathBadgeText([10, 20], '4', true)).toBe('4');
    expect(linePathBadgeText([10, 20], 'V2', true)).toBe('V2');
    expect(linePathBadgeText([10, 20], '4', false)).toBe('');
    expect(linePathBadgeText([10, 20, 30, 40], '4', true)).toBe('4');
  });
});
