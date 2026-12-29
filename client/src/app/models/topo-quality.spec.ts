import {
  itemCrumbs,
  itemLink,
  rankingRows,
  TopoQualityItem,
} from './topo-quality';

function item(patch: Partial<TopoQualityItem>): TopoQualityItem {
  return {
    kind: 'line',
    name: 'Item',
    cragSlug: 'c',
    sectorSlug: 's',
    areaSlug: 'a',
    lineSlug: 'l',
    cragName: 'Crag',
    sectorName: 'Sector',
    areaName: 'Area',
    ...patch,
  };
}

describe('topo-quality', () => {
  describe('itemCrumbs', () => {
    it('lists crag, sector and area for lines and topo images', () => {
      expect(itemCrumbs(item({ kind: 'line' }))).toEqual([
        'Crag',
        'Sector',
        'Area',
      ]);
      expect(itemCrumbs(item({ kind: 'topoImage' }))).toEqual([
        'Crag',
        'Sector',
        'Area',
      ]);
    });

    it('lists only ancestors for areas, sectors and crags', () => {
      expect(itemCrumbs(item({ kind: 'area' }))).toEqual(['Crag', 'Sector']);
      expect(itemCrumbs(item({ kind: 'sector' }))).toEqual(['Crag']);
      expect(itemCrumbs(item({ kind: 'crag' }))).toEqual([]);
    });

    it('skips placeholder crags and sectors', () => {
      expect(
        itemCrumbs(item({ cragSlug: '_default', sectorSlug: '_default' })),
      ).toEqual(['Area']);
    });

    it('skips missing names', () => {
      expect(
        itemCrumbs(
          item({ cragName: null, sectorName: undefined, areaName: null }),
        ),
      ).toEqual([]);
    });
  });

  describe('itemLink', () => {
    it.each([
      ['line', ['/topo', 'c', 's', 'a', 'l']],
      ['topoImage', ['/topo', 'c', 's', 'a', 'topo-images']],
      ['area', ['/topo', 'c', 's', 'a']],
      ['sector', ['/topo', 'c', 's']],
      ['crag', ['/topo', 'c']],
    ] as const)('links a %s', (kind, link) => {
      expect(itemLink(item({ kind }))).toEqual(link);
    });
  });

  describe('rankingRows', () => {
    it('deserializes users', () => {
      const rows = rankingRows([
        {
          rank: 1,
          points: 50,
          user: { id: 'u1', slug: 'jane', firstname: 'Jane', lastname: 'Doe' },
        },
      ]);
      expect(rows[0].rank).toBe(1);
      expect(rows[0].points).toBe(50);
      expect(rows[0].user.fullname).toBe('Jane Doe');
    });

    it('treats a missing payload as empty', () => {
      expect(rankingRows(null as never)).toEqual([]);
    });
  });
});
