import { isLineHoverPointer } from './line-hover-highlight';

describe('line hover highlight', () => {
  it('ignores a touch so a long-press does not highlight the line', () => {
    expect(isLineHoverPointer('touch')).toBe(false);
  });

  it('keeps hover highlighting for a mouse or pen', () => {
    expect(isLineHoverPointer('mouse')).toBe(true);
    expect(isLineHoverPointer('pen')).toBe(true);
  });
});
