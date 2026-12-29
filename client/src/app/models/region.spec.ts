import { Region } from './region';

/** Keys of `region_args` in server/src/webargs_schemas/region_args.py. All are required. */
const REGION_ARGS = ['description', 'image', 'name', 'rules', 'rulesTitle'];

const payload = {
  id: 'r1',
  timeCreated: '2026-01-02T10:00:00',
  timeUpdated: '2026-01-03T11:00:00',
  name: 'Fränkische',
  description: '<p>Region</p>',
  rules: '<p>Rules</p>',
  rulesTitle: 'Bird nesting',
  rulesUpdatedAt: '2026-02-01T08:30:00',
  image: { id: 'f1', filename: 'region.jpg', width: 10, height: 20 },
  ascentCount: 3,
  imageCount: 4,
  commentCount: 5,
  cragCount: 6,
  lineCount: 7,
  taskCount: 1,
};

describe('Region', () => {
  it('deserializes the API payload with server UTC dates', () => {
    const region = Region.deserialize(payload);
    expect(region.id).toBe('r1');
    expect(region.timeCreated).toEqual(new Date('2026-01-02T10:00:00Z'));
    expect(region.timeUpdated).toEqual(new Date('2026-01-03T11:00:00Z'));
    expect(region.rulesUpdatedAt).toEqual(new Date('2026-02-01T08:30:00Z'));
    expect(region.rulesTitle).toBe('Bird nesting');
    expect(region.image.id).toBe('f1');
    expect([
      region.ascentCount,
      region.imageCount,
      region.commentCount,
      region.cragCount,
      region.lineCount,
      region.taskCount,
    ]).toEqual([3, 4, 5, 6, 7, 1]);
  });

  it('defaults optional fields to null', () => {
    const region = Region.deserialize({ id: 'r1', name: 'R' });
    expect(region.rulesTitle).toBeNull();
    expect(region.rulesUpdatedAt).toBeNull();
    expect(region.image).toBeNull();
  });

  it('serializes exactly the fields region_args accepts', () => {
    const body = Region.serialize(Region.deserialize(payload));
    expect(Object.keys(body).sort()).toEqual(REGION_ARGS);
    expect(body).toEqual({
      name: 'Fränkische',
      description: '<p>Region</p>',
      rules: '<p>Rules</p>',
      rulesTitle: 'Bird nesting',
      image: 'f1',
    });
  });

  it('sends a null image id without an image', () => {
    expect(
      Region.serialize(Region.deserialize({ name: 'R' })).image,
    ).toBeNull();
  });
});
