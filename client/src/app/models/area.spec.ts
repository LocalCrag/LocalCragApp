import { ClosureScheduleType } from './closure-schedule';
import { Area } from './area';

/** Keys of `AreaArgsSchema` in server/src/webargs_schemas/area_args.py (no rules on areas). */
const AREA_ARGS = [
  'closureSchedules',
  'condicasterCragId',
  'condicasterCragName',
  'description',
  'mapMarkers',
  'name',
  'portraitImage',
  'secret',
  'shortDescription',
];

const sentKeys = (body: object) =>
  Object.keys(JSON.parse(JSON.stringify(body))).sort();

const payload = {
  id: 'a1',
  timeCreated: '2026-01-02T10:00:00',
  slug: 'block',
  orderIndex: 0,
  name: 'Block',
  description: null,
  shortDescription: null,
  secret: false,
  portraitImage: { id: 'img', filename: 'a.jpg', width: 1, height: 1 },
  sector: {
    id: 's1',
    slug: 'west',
    name: 'West',
    crag: { id: 'c1', slug: 'fj', name: 'FJ' },
  },
  lineCount: 1,
  ascentCount: 2,
  imageCount: 3,
  commentCount: 4,
  topoImageCount: 5,
  closed: false,
  closureSchedules: [
    { scheduleType: ClosureScheduleType.PERMANENT, reason: 'Gone' },
  ],
  mapMarkers: [],
  condicasterCragId: 5,
  condicasterCragName: 'Block',
  condiscore: 0.3,
};

describe('Area', () => {
  it('deserializes the parent chain and router link', () => {
    const area = Area.deserialize(payload);
    expect(area.sector?.crag?.slug).toBe('fj');
    expect(area.routerLink).toBe('/topo/fj/west/block');
    expect(area.topoImageCount).toBe(5);
    expect(area.portraitImage.id).toBe('img');
    expect(area.condiscore).toBe(0.3);
    expect(area.timeCreated).toEqual(new Date('2026-01-02T10:00:00Z'));
  });

  it('keeps the grade distribution of a list response', () => {
    const gradeDistribution = {
      BOULDER: { FB: { 20: 1 } },
      SPORT: {},
      TRAD: {},
    };
    expect(
      Area.deserialize({ ...payload, gradeDistribution }).gradeDistribution,
    ).toEqual(gradeDistribution);
    expect(Area.deserialize(payload).gradeDistribution).toBeNull();
  });

  it('has no router link without the full hierarchy', () => {
    expect(
      Area.deserialize({ ...payload, sector: null }).routerLink,
    ).toBeNull();
  });

  it('defaults optional fields', () => {
    const area = Area.deserialize({ id: 'a1', slug: 'a' });
    expect(area.publicationStatus).toBe('published');
    expect(area.sector).toBeNull();
    expect(area.mapMarkers).toBeNull();
    expect(area.condicasterCragId).toBeNull();
  });

  it('round-trips into the body area_args expects', () => {
    const body = Area.serialize(Area.deserialize(payload));
    expect(sentKeys(body)).toEqual(AREA_ARGS);
    expect(body).toEqual({
      name: 'Block',
      description: null,
      shortDescription: null,
      secret: false,
      portraitImage: 'img',
      mapMarkers: [],
      condicasterCragId: 5,
      condicasterCragName: 'Block',
      closureSchedules: [
        {
          id: null,
          scheduleType: ClosureScheduleType.PERMANENT,
          reason: 'Gone',
        },
      ],
    });
  });
});
