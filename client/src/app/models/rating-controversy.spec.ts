import { LineType } from '../enums/line-type';
import { RatingControversy, RatingControversyPage } from './rating-controversy';

/** Shape of `RatingControversyLineSchema` in server/src/marshmallow_schemas/rating_controversy_schema.py. */
const line = {
  id: 'l1',
  name: 'Line',
  slug: 'line',
  type: LineType.BOULDER,
  gradeScale: 'FB',
  authorGradeValue: 10,
  userGradeValue: 12,
  authorRating: 3,
  userRating: null,
  ascentCount: 5,
  gradeDiffers: true,
  ratingDiffers: true,
  faLogs: [
    {
      id: 'u1',
      slug: 'jane',
      firstname: 'Jane',
      lastname: 'Doe',
      year: 2001,
      date: '2001-06-03',
    },
    {
      id: 'u2',
      slug: 'x',
      firstname: null,
      lastname: 'X',
      year: null,
      date: null,
    },
  ],
  authorFaDate: '2000-05-01',
  authorFaYear: 2000,
  authorFaName: 'Old',
  earliestFaDate: '2001-06-03',
  earliestFaYear: 2001,
  area: { name: 'A', slug: 'a' },
  sector: { name: 'S', slug: 's' },
  crag: { name: 'C', slug: 'c' },
};

describe('RatingControversy', () => {
  it('deserializes grades, FA logs as local dates and the router link', () => {
    const row = RatingControversy.deserialize(line);
    expect(row.routerLink).toBe('/topo/c/s/a/line');
    expect(row.authorFaDate).toEqual(new Date(2000, 4, 1));
    expect(row.earliestFaDate).toEqual(new Date(2001, 5, 3));
    expect(row.userRating).toBeNull();
    expect(row.faLogs.map((l) => [l.fullname, l.routerLink, l.year])).toEqual([
      ['Jane Doe', '/users/jane', 2001],
      ['X', '/users/x', null],
    ]);
    expect(row.faLogs[0].date).toEqual(new Date(2001, 5, 3));
    expect(row.faLogs[1].date).toBeNull();
  });

  it('defaults missing FA data to null', () => {
    const row = RatingControversy.deserialize({
      ...line,
      faLogs: undefined,
      authorFaDate: null,
      authorFaYear: undefined,
      authorFaName: undefined,
      earliestFaDate: null,
      earliestFaYear: undefined,
      authorRating: undefined,
    });
    expect(row.faLogs).toEqual([]);
    expect(row.authorFaDate).toBeNull();
    expect(row.authorFaYear).toBeNull();
    expect(row.authorFaName).toBeNull();
    expect(row.earliestFaYear).toBeNull();
    expect(row.authorRating).toBeNull();
  });
});

describe('RatingControversyPage', () => {
  it('deserializes items and flags', () => {
    const page = RatingControversyPage.deserialize({
      items: [line],
      hasNext: 1,
      kind: 'fa-date',
      compareGrades: true,
      compareRatings: 0,
      compareFa: 'yes',
    });
    expect(page.items).toHaveLength(1);
    expect(page.hasNext).toBe(true);
    expect(page.kind).toBe('fa-date');
    expect(page.compareGrades).toBe(true);
    expect(page.compareRatings).toBe(false);
    expect(page.compareFa).toBe(true);
  });

  it('drops unknown kinds and handles an empty payload', () => {
    expect(
      RatingControversyPage.deserialize({ kind: 'height' }).kind,
    ).toBeNull();
    expect(RatingControversyPage.deserialize(null)).toMatchObject({
      items: [],
      hasNext: false,
      kind: null,
    });
  });
});
