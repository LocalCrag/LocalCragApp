import { Drying } from '../../../enums/drying';
import { LineType } from '../../../enums/line-type';
import { StartingPosition } from '../../../enums/starting-position';
import { ApiQueryParams } from '../../../utility/http/query-params';
import { appendLineListQueryParams } from './line-list-api-query';
import { defaultLineListAdvancedFilters } from './line-list-filter.logic';

const fb = {
  label: 'FB',
  value: { lineType: LineType.BOULDER, gradeScale: 'FB' },
};

describe('appendLineListQueryParams', () => {
  it('adds nothing for default filters and ALL scale', () => {
    const params: ApiQueryParams = { page: 1 };
    appendLineListQueryParams(
      params,
      defaultLineListAdvancedFilters(),
      { value: undefined },
      [0, 10],
    );
    expect(params).toEqual({ page: 1 });
  });

  it('sends the grade range with line type and scale', () => {
    const params: ApiQueryParams = {};
    appendLineListQueryParams(
      params,
      defaultLineListAdvancedFilters(),
      fb,
      [3, 12],
    );
    expect(params).toEqual({
      line_type: 'BOULDER',
      grade_scale: 'FB',
      min_grade: 3,
      max_grade: 12,
    });
  });

  it('uses -2 when the lower grade bound is null', () => {
    const params: ApiQueryParams = {};
    appendLineListQueryParams(params, defaultLineListAdvancedFilters(), fb, [
      null,
      12,
    ]);
    expect(params.min_grade).toBe(-2);
  });

  it('skips the grade range when the upper bound is missing', () => {
    const params: ApiQueryParams = {};
    appendLineListQueryParams(params, defaultLineListAdvancedFilters(), fb, [
      3,
      null,
    ]);
    expect(params).toEqual({});
  });

  it('maps every advanced filter to the server param names', () => {
    const params: ApiQueryParams = {};
    appendLineListQueryParams(
      params,
      {
        requiredBoolKeys: ['dyno', 'noTopout'],
        minRating: 2,
        maxRating: 5,
        startingPosition: StartingPosition.SIT,
        drying: Drying.FAST,
        hasVideo: 'no',
        faYearFrom: 1990,
        faYearTo: 2001,
        climbState: 'notClimbed',
      },
      undefined,
      [],
    );
    expect(params).toEqual({
      required_bools: 'dyno,noTopout',
      min_rating: 2,
      max_rating: 5,
      starting_position: 'SIT',
      drying: 'FAST',
      has_video: 'no',
      fa_year_from: 1990,
      fa_year_to: 2001,
      climb_filter: 'not_climbed',
    });
  });

  it('always sends both rating bounds together', () => {
    const params: ApiQueryParams = {};
    appendLineListQueryParams(
      params,
      { ...defaultLineListAdvancedFilters(), maxRating: 3 },
      undefined,
      [],
    );
    expect(params).toEqual({ min_rating: 0, max_rating: 3 });
  });

  it('maps the climbed state', () => {
    const params: ApiQueryParams = {};
    appendLineListQueryParams(
      params,
      { ...defaultLineListAdvancedFilters(), climbState: 'climbed' },
      undefined,
      [],
    );
    expect(params).toEqual({ climb_filter: 'climbed' });
  });
});
