import { Area } from './area';
import { Ascent } from './ascent';
import { Crag } from './crag';
import { Line } from './line';
import { deserializeLCObject, getObjectType, ObjectType } from './object';
import { Post } from './post';
import { Region } from './region';
import { RockExplorerFeature } from './rock-explorer-feature';
import { Sector } from './sector';
import { User } from './user';

const user = { id: 'u1', slug: 'jane', firstname: 'Jane', lastname: 'Doe' };
const crag = { id: 'c1', slug: 'c', name: 'C' };
const sector = { id: 's1', slug: 's', name: 'S', crag };
const area = { id: 'a1', slug: 'a', name: 'A', sector };
const line = { id: 'l1', slug: 'l', name: 'L', area };

const cases: [ObjectType, object, new () => unknown][] = [
  [ObjectType.Region, { id: 'r1', name: 'R' }, Region],
  [ObjectType.Crag, crag, Crag],
  [ObjectType.Sector, sector, Sector],
  [ObjectType.Area, area, Area],
  [ObjectType.Line, line, Line],
  [ObjectType.User, user, User],
  [
    ObjectType.Post,
    { id: 'p1', slug: 'p', title: 'News', createdBy: user },
    Post,
  ],
  [
    ObjectType.RockExplorerFeature,
    { id: 'f1', title: 'Boulder' },
    RockExplorerFeature,
  ],
  [
    ObjectType.Ascent,
    { id: 'as1', gradeValue: 5, line, crag, sector, area, createdBy: user },
    Ascent,
  ],
];

describe('LC objects', () => {
  it.each(cases)(
    'deserializes %s and maps it back to its type',
    (type, payload, cls) => {
      const object = deserializeLCObject(type, payload);
      expect(object).toBeInstanceOf(cls);
      expect(getObjectType(object)).toBe(type);
    },
  );

  it('gives posts an empty text because the search schema has none', () => {
    const post = deserializeLCObject(ObjectType.Post, {
      id: 'p1',
      title: 'T',
    }) as Post;
    expect(post.text).toBe('');
  });

  it('returns null for an unknown type', () => {
    expect(deserializeLCObject('Gym' as ObjectType, {})).toBeNull();
  });

  it('throws for objects of an unknown class', () => {
    expect(() => getObjectType({} as never)).toThrow('Unknown object type');
  });
});
