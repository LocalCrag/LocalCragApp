import { Crag } from './crag';
import { Line } from './line';
import { RockExplorerFeature } from './rock-explorer-feature';
import { Searchable } from './searchable';
import { User } from './user';

/** Item types match `SearchableItemTypeEnum` on the server (resources/search_resources.py). */
describe('Searchable', () => {
  it.each([
    ['LINE', { id: 'l1', slug: 'l', name: 'Line' }, 'line', 'Line'],
    ['AREA', { id: 'a1', slug: 'a', name: 'Area' }, 'area', 'Area'],
    ['SECTOR', { id: 's1', slug: 's', name: 'Sector' }, 'sector', 'Sector'],
    ['CRAG', { id: 'c1', slug: 'c', name: 'Crag' }, 'crag', 'Crag'],
    [
      'USER',
      { id: 'u1', slug: 'jane', firstname: 'Jane', lastname: 'Doe' },
      'user',
      'Jane Doe',
    ],
    [
      'ROCK_EXPLORER_FEATURE',
      { id: 'f1', title: 'Boulder' },
      'rockExplorerFeature',
      'Boulder',
    ],
  ] as const)('deserializes a %s hit', (type, item, field, name) => {
    const searchable = Searchable.deserialize({ type, item });
    expect(searchable[field]).toBeTruthy();
    expect(searchable.name).toBe(name);
    expect(searchable.id).toBe(item.id);
  });

  it('uses an empty name for an untitled rock explorer feature', () => {
    const searchable = Searchable.deserialize({
      type: 'ROCK_EXPLORER_FEATURE',
      item: { id: 'f1' },
    });
    expect(searchable.name).toBe('');
  });

  it('leaves unknown types empty', () => {
    const searchable = Searchable.deserialize({
      type: 'POST',
      item: { id: 'p' },
    });
    expect(searchable.id).toBeUndefined();
    expect(searchable.name).toBeUndefined();
  });

  it('wraps existing models', () => {
    const line = Line.deserialize({ id: 'l1', slug: 'l', name: 'Line' });
    expect(Searchable.fromObject(line)).toMatchObject({
      line,
      id: 'l1',
      name: 'Line',
    });
    const crag = Crag.deserialize({ id: 'c1', slug: 'c', name: 'Crag' });
    expect(Searchable.fromObject(crag).crag).toBe(crag);
    const user = User.deserialize({ id: 'u1', firstname: 'A', lastname: 'B' });
    expect(Searchable.fromObject(user).name).toBe('A B');
    const feature = RockExplorerFeature.deserialize({ id: 'f1' });
    expect(Searchable.fromObject(feature)).toMatchObject({
      rockExplorerFeature: feature,
      name: '',
    });
  });
});
