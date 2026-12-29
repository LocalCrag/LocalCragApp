import { ReleaseNoteItemType } from '../models/release-note-bundle';
import {
  releaseNoteBundleItemsInDisplayOrder,
  releaseNoteBundleSections,
} from './release-note-bundle-sections';

const bundle = {
  id: 'b1',
  timeCreated: '2026-01-01T00:00:00',
  items: [
    { key: 'fix.a', type: ReleaseNoteItemType.FIX },
    { key: 'feat.a', type: ReleaseNoteItemType.FEATURE },
    { key: 'fix.b', type: ReleaseNoteItemType.FIX },
    { key: 'feat.b', type: ReleaseNoteItemType.FEATURE },
  ],
};

describe('releaseNoteBundleSections', () => {
  it('returns nothing for a missing or empty bundle', () => {
    expect(releaseNoteBundleSections(null)).toEqual([]);
    expect(releaseNoteBundleSections({ ...bundle, items: [] })).toEqual([]);
  });

  it('groups features before fixes and keeps item order within a group', () => {
    expect(releaseNoteBundleSections(bundle)).toEqual([
      {
        type: ReleaseNoteItemType.FEATURE,
        items: [bundle.items[1], bundle.items[3]],
      },
      {
        type: ReleaseNoteItemType.FIX,
        items: [bundle.items[0], bundle.items[2]],
      },
    ]);
  });

  it('omits empty sections', () => {
    expect(
      releaseNoteBundleSections({ ...bundle, items: [bundle.items[0]] }).map(
        (s) => s.type,
      ),
    ).toEqual([ReleaseNoteItemType.FIX]);
  });

  it('drops items with an unknown type', () => {
    const items = [{ key: 'x', type: 'CHORE' as ReleaseNoteItemType }];
    expect(releaseNoteBundleSections({ ...bundle, items })).toEqual([]);
  });
});

describe('releaseNoteBundleItemsInDisplayOrder', () => {
  it('flattens sections in display order', () => {
    expect(
      releaseNoteBundleItemsInDisplayOrder(bundle).map((i) => i.key),
    ).toEqual(['feat.a', 'feat.b', 'fix.a', 'fix.b']);
    expect(releaseNoteBundleItemsInDisplayOrder(null)).toEqual([]);
  });
});
