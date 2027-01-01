import { Drying } from '../../../enums/drying';
import { LineType } from '../../../enums/line-type';
import { StartingPosition } from '../../../enums/starting-position';
import {
  advancedLineListFiltersActive,
  defaultLineListAdvancedFilters,
  defaultLineListScaleKey,
  LineListAdvancedFilters,
  LineListScaleSelectItem,
  lineListSliderScale,
  omitGymHiddenLineFilters,
  omitLoggedInOnlyLineFilters,
  sanitizeLineListAdvancedFilters,
} from './line-list-filter.logic';

const all: LineListScaleSelectItem = { label: 'ALL', value: undefined };
const fb: LineListScaleSelectItem = {
  label: 'FB',
  value: { lineType: LineType.BOULDER, gradeScale: 'FB' },
};
const uiaa: LineListScaleSelectItem = {
  label: 'UIAA',
  value: { lineType: LineType.SPORT, gradeScale: 'UIAA' },
};

describe('line-list-filter.logic', () => {
  describe('defaultLineListAdvancedFilters', () => {
    it('does not narrow the list', () => {
      expect(
        advancedLineListFiltersActive(defaultLineListAdvancedFilters()),
      ).toBe(false);
    });

    it('returns a fresh object every call', () => {
      const a = defaultLineListAdvancedFilters();
      a.requiredBoolKeys.push('dyno');
      expect(defaultLineListAdvancedFilters().requiredBoolKeys).toEqual([]);
    });
  });

  describe('advancedLineListFiltersActive', () => {
    const cases: [string, Partial<LineListAdvancedFilters>][] = [
      ['required bools', { requiredBoolKeys: ['dyno'] }],
      ['min rating', { minRating: 1 }],
      ['max rating', { maxRating: 4 }],
      ['starting position', { startingPosition: StartingPosition.SIT }],
      ['drying', { drying: Drying.FAST }],
      ['video', { hasVideo: 'no' }],
      ['FA year from', { faYearFrom: 2000 }],
      ['FA year to', { faYearTo: 2010 }],
      ['climb state', { climbState: 'climbed' }],
    ];
    it.each(cases)('is active for %s', (_name, patch) => {
      expect(
        advancedLineListFiltersActive({
          ...defaultLineListAdvancedFilters(),
          ...patch,
        }),
      ).toBe(true);
    });
  });

  describe('omitLoggedInOnlyLineFilters', () => {
    it('drops the climb filter and keeps the rest', () => {
      const filters: LineListAdvancedFilters = {
        ...defaultLineListAdvancedFilters(),
        requiredBoolKeys: ['dyno'],
        minRating: 2,
        hasVideo: 'yes',
        climbState: 'climbed',
      };
      const result = omitLoggedInOnlyLineFilters(filters);
      expect(result).toEqual({ ...filters, climbState: 'any' });
      expect(filters.climbState).toBe('climbed');
      expect(
        advancedLineListFiltersActive(
          omitLoggedInOnlyLineFilters({
            ...defaultLineListAdvancedFilters(),
            climbState: 'notClimbed',
          }),
        ),
      ).toBe(false);
    });
  });

  describe('omitGymHiddenLineFilters', () => {
    it('drops outdoor-only filters and keeps the rest', () => {
      const result = omitGymHiddenLineFilters({
        ...defaultLineListAdvancedFilters(),
        requiredBoolKeys: [
          'highball',
          'dyno',
          'lowball',
          'noTopout',
          'badDropzone',
          'crimps',
        ],
        startingPosition: StartingPosition.SIT,
        drying: Drying.SLOW,
        faYearFrom: 1990,
        faYearTo: 2000,
        minRating: 2,
        hasVideo: 'yes',
        climbState: 'notClimbed',
      });
      expect(result).toEqual({
        ...defaultLineListAdvancedFilters(),
        requiredBoolKeys: ['dyno', 'crimps'],
        minRating: 2,
        hasVideo: 'yes',
        climbState: 'notClimbed',
      });
    });
  });

  describe('sanitizeLineListAdvancedFilters', () => {
    it.each([null, undefined, 'junk'])('returns defaults for %s', (raw) => {
      expect(
        sanitizeLineListAdvancedFilters(
          raw as Partial<LineListAdvancedFilters> | null | undefined,
        ),
      ).toEqual(defaultLineListAdvancedFilters());
    });

    it('keeps a valid payload unchanged', () => {
      const valid: LineListAdvancedFilters = {
        requiredBoolKeys: ['dyno', 'arete'],
        minRating: 1,
        maxRating: 4,
        startingPosition: StartingPosition.STAND,
        drying: Drying.FAST,
        hasVideo: 'yes',
        faYearFrom: 1999,
        faYearTo: 2020,
        climbState: 'climbed',
      };
      expect(sanitizeLineListAdvancedFilters(valid)).toEqual(valid);
    });

    it('drops unknown and non-string bool keys', () => {
      const result = sanitizeLineListAdvancedFilters({
        requiredBoolKeys: ['dyno', 'flying', 42, null, 'slab'] as never,
      });
      expect(result.requiredBoolKeys).toEqual(['dyno', 'slab']);
    });

    it('treats a non-array bool list as empty', () => {
      expect(
        sanitizeLineListAdvancedFilters({
          requiredBoolKeys: 'dyno' as never,
        }).requiredBoolKeys,
      ).toEqual([]);
    });

    it('swaps the rating range when min > max', () => {
      const result = sanitizeLineListAdvancedFilters({
        minRating: 4,
        maxRating: 1,
      });
      expect(result.minRating).toBe(1);
      expect(result.maxRating).toBe(4);
    });

    it('falls back to the default for out-of-range or non-number ratings', () => {
      const result = sanitizeLineListAdvancedFilters({
        minRating: -1,
        maxRating: '3' as never,
      });
      expect(result.minRating).toBe(0);
      expect(result.maxRating).toBe(5);
      expect(
        sanitizeLineListAdvancedFilters({ minRating: 2, maxRating: 7 })
          .maxRating,
      ).toBe(5);
    });

    it('resets unknown drying, video and climb modes', () => {
      const result = sanitizeLineListAdvancedFilters({
        drying: 'WET' as never,
        hasVideo: 'maybe' as never,
        climbState: 'flashed' as never,
      });
      expect(result.drying).toBeNull();
      expect(result.hasVideo).toBe('any');
      expect(result.climbState).toBe('any');
    });

    it('drops zero, negative and non-number FA years', () => {
      const result = sanitizeLineListAdvancedFilters({
        faYearFrom: 0,
        faYearTo: '2000' as never,
      });
      expect(result.faYearFrom).toBeNull();
      expect(result.faYearTo).toBeNull();
      expect(
        sanitizeLineListAdvancedFilters({ faYearFrom: -5 }).faYearFrom,
      ).toBeNull();
    });

    // The server answers 400 for unknown starting positions (util/line_list_query_args.py).
    it('drops an unknown starting position', () => {
      expect(
        sanitizeLineListAdvancedFilters({
          startingPosition: 'HANGING' as never,
        }).startingPosition,
      ).toBeNull();
    });

    it('keeps a known starting position', () => {
      expect(
        sanitizeLineListAdvancedFilters({
          startingPosition: StartingPosition.CROUCH,
        }).startingPosition,
      ).toBe(StartingPosition.CROUCH);
    });
  });

  describe('lineListSliderScale', () => {
    it('prefers the selected concrete scale', () => {
      expect(lineListSliderScale([all, fb, uiaa], uiaa)).toBe(uiaa);
    });

    it('uses the first concrete scale for ALL or no selection', () => {
      expect(lineListSliderScale([all, fb, uiaa], all)).toBe(fb);
      expect(lineListSliderScale([all, fb, uiaa], undefined)).toBe(fb);
    });

    it('returns undefined without concrete scales', () => {
      expect(lineListSliderScale([all], all)).toBeUndefined();
    });
  });

  describe('defaultLineListScaleKey', () => {
    it('is undefined for no scales', () => {
      expect(defaultLineListScaleKey([])).toBeUndefined();
    });

    it('uses the only concrete scale', () => {
      expect(defaultLineListScaleKey([all, fb])).toBe(fb);
    });

    it('falls back to ALL when it is the only entry', () => {
      expect(defaultLineListScaleKey([all])).toBe(all);
    });

    it('defaults to ALL with several scales', () => {
      expect(defaultLineListScaleKey([all, fb, uiaa])).toBe(all);
    });
  });
});
