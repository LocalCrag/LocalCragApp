export type OverlapCandidate = {
  id: string;
  kind: 'feature' | 'draft';
  title: string | null;
  /** Source geometry area. Null when the geometry is not a polygon. */
  areaSqM: number | null;
};

/**
 * Order map features that share a click.
 * Smallest polygon first, so a rock inside a larger area is the first choice.
 * Tile-clipped render geometry must not be used for `areaSqM`.
 */
export function orderOverlappingCandidates(
  candidates: readonly OverlapCandidate[],
): OverlapCandidate[] {
  const byKey = new Map<string, OverlapCandidate>();
  for (const candidate of candidates) {
    if (!candidate.id) {
      continue;
    }
    const key = `${candidate.kind}:${candidate.id}`;
    if (!byKey.has(key)) {
      byKey.set(key, candidate);
    }
  }
  return [...byKey.values()].sort(compareOverlapCandidates);
}

function compareOverlapCandidates(
  a: OverlapCandidate,
  b: OverlapCandidate,
): number {
  const areaA = a.areaSqM ?? Number.POSITIVE_INFINITY;
  const areaB = b.areaSqM ?? Number.POSITIVE_INFINITY;
  if (areaA !== areaB) {
    return areaA - areaB;
  }
  const titleA = (a.title ?? '').toLocaleLowerCase();
  const titleB = (b.title ?? '').toLocaleLowerCase();
  if (titleA !== titleB) {
    return titleA < titleB ? -1 : 1;
  }
  if (a.kind !== b.kind) {
    return a.kind < b.kind ? -1 : 1;
  }
  if (a.id === b.id) {
    return 0;
  }
  return a.id < b.id ? -1 : 1;
}
