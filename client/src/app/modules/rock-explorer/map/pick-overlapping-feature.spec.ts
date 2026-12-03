import {
  orderOverlappingCandidates,
  OverlapCandidate,
} from './pick-overlapping-feature';

function candidate(
  partial: Partial<OverlapCandidate> & Pick<OverlapCandidate, 'id'>,
): OverlapCandidate {
  return {
    kind: 'feature',
    title: partial.id,
    areaSqM: 10,
    ...partial,
  };
}

describe('orderOverlappingCandidates', () => {
  it('returns an empty list when nothing was hit', () => {
    expect(orderOverlappingCandidates([])).toEqual([]);
  });

  it('puts the smallest polygon first', () => {
    const ordered = orderOverlappingCandidates([
      candidate({ id: 'large', areaSqM: 5_000 }),
      candidate({ id: 'small', areaSqM: 40 }),
      candidate({ id: 'mid', areaSqM: 800 }),
    ]);
    expect(ordered.map((item) => item.id)).toEqual(['small', 'mid', 'large']);
  });

  it('drops duplicate hits of the same feature', () => {
    const ordered = orderOverlappingCandidates([
      candidate({ id: 'a', areaSqM: 10, title: 'First' }),
      candidate({ id: 'a', areaSqM: 99, title: 'Tile copy' }),
    ]);
    expect(ordered).toEqual([
      candidate({ id: 'a', areaSqM: 10, title: 'First' }),
    ]);
  });

  it('keeps a feature and a draft that share an id', () => {
    const ordered = orderOverlappingCandidates([
      candidate({ id: 'same', kind: 'feature', areaSqM: 20, title: 'Same' }),
      candidate({ id: 'same', kind: 'draft', areaSqM: 20, title: 'Same' }),
    ]);
    expect(ordered.map((item) => `${item.kind}:${item.id}`)).toEqual([
      'draft:same',
      'feature:same',
    ]);
  });

  it('sorts missing areas after real polygons, then by title', () => {
    const ordered = orderOverlappingCandidates([
      candidate({ id: 'point', areaSqM: null, title: 'Pin' }),
      candidate({ id: 'zeta', areaSqM: 100, title: 'Zeta' }),
      candidate({ id: 'alpha', areaSqM: 100, title: 'Alpha' }),
    ]);
    expect(ordered.map((item) => item.id)).toEqual(['alpha', 'zeta', 'point']);
  });
});
