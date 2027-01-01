import { highlightColor, textColor } from './color';

describe('highlightColor', () => {
  it('darkens a light colour and lightens a dark one', () => {
    expect(highlightColor('#e57373')).toBe('#a93737');
    expect(highlightColor('#102030')).toBe('#4c5c6c');
  });

  it('returns undefined without a colour', () => {
    expect(highlightColor(undefined)).toBeUndefined();
    expect(highlightColor('')).toBeUndefined();
  });

  it.each([
    ['rgb(229, 115, 115)'],
    ['rgba(229, 115, 115, 0.5)'],
    ['rgb(229,115,115)'],
    ['RGB(229 115 115)'],
    ['#E57373'],
    ['#e57373ff'],
  ])('reads %s like #e57373', (color) => {
    expect(highlightColor(color)).toBe('#a93737');
    expect(textColor(color)).toBe('#000000');
  });

  it.each([['hsl(0, 65%, 67%)'], ['hsla(0, 65%, 67%, 0.5)']])(
    'reads %s like rgb(226, 116, 116)',
    (color) => {
      expect(highlightColor(color)).toBe('#a63838');
      expect(textColor(color)).toBe('#000000');
    },
  );

  it('reads short hex colours', () => {
    expect(highlightColor('#abc')).toBe(highlightColor('#aabbcc'));
    expect(highlightColor('#abcf')).toBe(highlightColor('#aabbcc'));
    expect(textColor('#123')).toBe('#ffffff');
  });

  it.each([
    ['cmyk(0%, 50%, 50%, 10%)'],
    ['hsv(0, 50%, 90%)'],
    ['red'],
    ['#12'],
  ])('returns undefined for %s, which it cannot read', (color) => {
    expect(highlightColor(color)).toBeUndefined();
    expect(textColor(color)).toBeUndefined();
  });
});

describe('textColor', () => {
  it('picks white on dark and black on light colours', () => {
    expect(textColor('#102030')).toBe('#ffffff');
    expect(textColor('#f0f0f0')).toBe('#000000');
    expect(textColor('rgb(16, 32, 48)')).toBe('#ffffff');
    expect(textColor('hsl(210, 50%, 13%)')).toBe('#ffffff');
  });

  it('uses the overrides', () => {
    expect(textColor('#f0f0f0', '#2e3132')).toBe('#2e3132');
    expect(textColor('#102030', undefined, '#eeeeee')).toBe('#eeeeee');
  });

  it('returns undefined without a colour', () => {
    expect(textColor(undefined)).toBeUndefined();
  });
});
