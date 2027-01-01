import { FeatureCollection, Geometry } from 'geojson';
import {
  RockExplorerListRow,
  compareRockExplorerListRows,
  formatRockExplorerAreaSqM,
  rockExplorerFeaturesToListRows,
} from './rock-explorer-list-rows';

function row(overrides: Partial<RockExplorerListRow>): RockExplorerListRow {
  return {
    id: 'id',
    title: null,
    potential: null,
    rockQuality: null,
    rockType: null,
    areaSqM: null,
    ...overrides,
  };
}

describe('rockExplorerFeaturesToListRows', () => {
  it('maps feature properties and computes polygon area', () => {
    const collection: FeatureCollection<Geometry> = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          id: 'f1',
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [8, 50],
                [8.001, 50],
                [8.001, 50.001],
                [8, 50.001],
                [8, 50],
              ],
            ],
          },
          properties: {
            title: 'Big rock',
            potential: 'HIGH',
            rockQuality: 'GOOD',
            rockType: 'GRANITE',
          },
        },
      ],
    };
    const [result] = rockExplorerFeaturesToListRows(collection);
    expect(result.id).toBe('f1');
    expect(result.title).toBe('Big rock');
    expect(result.potential).toBe('HIGH');
    expect(result.rockQuality).toBe('GOOD');
    expect(result.rockType).toBe('GRANITE');
    // ~71 m × 111 m at 50°N
    expect(result.areaSqM).toBeGreaterThan(7000);
    expect(result.areaSqM).toBeLessThan(9000);
  });

  it('falls back to properties.id, nulls missing props and gives points no area', () => {
    const rows = rockExplorerFeaturesToListRows({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [8, 50] },
          properties: { id: 'p1' },
        },
      ],
    });
    expect(rows).toEqual([row({ id: 'p1', areaSqM: null })]);
  });

  it('skips features without any id', () => {
    const rows = rockExplorerFeaturesToListRows({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [8, 50] },
          properties: { id: '   ' },
        },
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [8, 50] },
          properties: null,
        },
      ],
    });
    expect(rows).toEqual([]);
  });
});

describe('formatRockExplorerAreaSqM', () => {
  it('returns null for unknown areas', () => {
    expect(formatRockExplorerAreaSqM(null)).toBeNull();
  });

  it('rounds small areas to square metres', () => {
    expect(formatRockExplorerAreaSqM(42.6)).toBe('43 m²');
  });

  it('switches to hectares from 10,000 m²', () => {
    expect(formatRockExplorerAreaSqM(9_999)).toMatch(/ m²$/);
    expect(formatRockExplorerAreaSqM(10_000)).toBe('1 ha');
    expect(formatRockExplorerAreaSqM(25_000)).toBe(
      `${(2.5).toLocaleString()} ha`,
    );
  });
});

describe('compareRockExplorerListRows', () => {
  it('sorts strings case-insensitively in both directions', () => {
    const a = row({ title: 'alpha' });
    const b = row({ title: 'Beta' });
    expect(compareRockExplorerListRows(a, b, 'title', 1)).toBe(-1);
    expect(compareRockExplorerListRows(a, b, 'title', -1)).toBe(1);
    expect(
      compareRockExplorerListRows(
        row({ title: 'Same' }),
        row({ title: 'same' }),
        'title',
        1,
      ),
    ).toBe(0);
  });

  it('treats a missing string as empty, sorting it first ascending', () => {
    expect(
      compareRockExplorerListRows(
        row({ title: null }),
        row({ title: 'a' }),
        'title',
        1,
      ),
    ).toBe(-1);
  });

  it('sorts areas numerically with unknown areas below zero', () => {
    const small = row({ areaSqM: 5 });
    const large = row({ areaSqM: 100 });
    const unknown = row({ areaSqM: null });
    expect(
      compareRockExplorerListRows(small, large, 'areaSqM', 1),
    ).toBeLessThan(0);
    expect(
      compareRockExplorerListRows(small, large, 'areaSqM', -1),
    ).toBeGreaterThan(0);
    expect(
      compareRockExplorerListRows(unknown, row({ areaSqM: 0 }), 'areaSqM', 1),
    ).toBeLessThan(0);
  });

  it('sorts potential and rock quality by rank instead of by enum key', () => {
    const sorted = (
      field: 'potential' | 'rockQuality',
      values: (string | null)[],
      order: 1 | -1,
    ) =>
      values
        .map((value) => row({ [field]: value }))
        .sort((a, b) => compareRockExplorerListRows(a, b, field, order))
        .map((r) => r[field]);

    expect(
      sorted(
        'potential',
        ['LOW', 'UNEXPLORED_HIGH', 'HIGH', null, 'NONE', 'MEDIUM'],
        1,
      ),
    ).toEqual([null, 'HIGH', 'MEDIUM', 'LOW', 'NONE', 'UNEXPLORED_HIGH']);
    expect(sorted('potential', ['LOW', 'HIGH', null, 'MEDIUM'], -1)).toEqual([
      'LOW',
      'MEDIUM',
      'HIGH',
      null,
    ]);
    expect(sorted('rockQuality', ['CHOSS', 'OK', null, 'PRIME'], 1)).toEqual([
      null,
      'PRIME',
      'OK',
      'CHOSS',
    ]);
  });
});
