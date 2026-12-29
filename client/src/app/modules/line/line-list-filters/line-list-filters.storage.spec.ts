import { LineType } from '../../../enums/line-type';
import { defaultLineListAdvancedFilters } from './line-list-filter.logic';
import {
  loadLineListFilters,
  saveLineListFilters,
} from './line-list-filters.storage';

const KEY = 'lineListFiltersV1';

describe('line-list-filters.storage', () => {
  beforeEach(() => localStorage.removeItem(KEY));
  afterEach(() => {
    localStorage.removeItem(KEY);
    vi.restoreAllMocks();
  });

  it('returns null when nothing is stored', () => {
    expect(loadLineListFilters()).toBeNull();
  });

  it('round-trips a saved payload', () => {
    const payload = {
      advanced: { ...defaultLineListAdvancedFilters(), minRating: 2 },
      grade: {
        scale: { lineType: LineType.SPORT, gradeScale: 'UIAA' },
        range: [1, 9] as [number, number],
      },
    };
    saveLineListFilters(payload);
    expect(loadLineListFilters()).toEqual(payload);
  });

  it('accepts a null scale', () => {
    saveLineListFilters({
      advanced: defaultLineListAdvancedFilters(),
      grade: { scale: null, range: [0, 5] },
    });
    expect(loadLineListFilters()?.grade.scale).toBeNull();
  });

  it('sanitizes the stored advanced filters', () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        advanced: {
          requiredBoolKeys: ['dyno', 'unknown'],
          minRating: 5,
          maxRating: 1,
        },
        grade: { scale: null, range: [0, 5] },
      }),
    );
    const loaded = loadLineListFilters();
    expect(loaded?.advanced.requiredBoolKeys).toEqual(['dyno']);
    expect(loaded?.advanced.minRating).toBe(1);
    expect(loaded?.advanced.maxRating).toBe(5);
  });

  it.each([
    ['invalid JSON', '{not json'],
    ['null', 'null'],
    ['missing grade', JSON.stringify({ advanced: {} })],
    ['missing advanced', JSON.stringify({ grade: { range: [0, 1] } })],
    [
      'scale with wrong types',
      JSON.stringify({
        advanced: {},
        grade: { scale: { lineType: 1, gradeScale: 'FB' }, range: [0, 1] },
      }),
    ],
    [
      'range too short',
      JSON.stringify({ advanced: {}, grade: { scale: null, range: [0] } }),
    ],
    [
      'range with strings',
      JSON.stringify({
        advanced: {},
        grade: { scale: null, range: ['0', 1] },
      }),
    ],
    [
      'range not an array',
      JSON.stringify({ advanced: {}, grade: { scale: null, range: 3 } }),
    ],
  ])('returns null for %s', (_name, raw) => {
    localStorage.setItem(KEY, raw);
    expect(loadLineListFilters()).toBeNull();
  });

  it('ignores storage write errors', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });
    expect(() =>
      saveLineListFilters({
        advanced: defaultLineListAdvancedFilters(),
        grade: { scale: null, range: [0, 1] },
      }),
    ).not.toThrow();
  });
});
