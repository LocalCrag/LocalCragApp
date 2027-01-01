import { MapMarkerType } from '../enums/map-marker-type';
import { ClosureScheduleType } from './closure-schedule';
import { Sector } from './sector';

/** Keys of `SectorArgsSchema` in server/src/webargs_schemas/sector_args.py. */
const SECTOR_ARGS = [
  'closureSchedules',
  'condicasterCragId',
  'condicasterCragName',
  'description',
  'mapMarkers',
  'name',
  'portraitImage',
  'rules',
  'rulesTitle',
  'secret',
  'shortDescription',
];

const sentKeys = (body: object) =>
  Object.keys(JSON.parse(JSON.stringify(body))).sort();

const payload = {
  id: 's1',
  timeCreated: '2026-01-02T10:00:00',
  slug: 'west-wall',
  orderIndex: 1,
  name: 'West wall',
  description: '<p>Desc</p>',
  shortDescription: 'Short',
  rules: '<p>Rules</p>',
  rulesTitle: null,
  rulesUpdatedAt: '2026-03-01T00:00:00',
  secret: true,
  portraitImage: null,
  crag: { id: 'c1', slug: 'frankenjura', name: 'FJ' },
  areas: [{ id: 'a1', slug: 'block', name: 'Block' }],
  lineCount: 1,
  ascentCount: 2,
  imageCount: 3,
  commentCount: 4,
  areaCount: 5,
  closed: false,
  closureSchedules: [
    {
      id: null,
      scheduleType: ClosureScheduleType.FIXED,
      reason: null,
      startDate: '2026-05-01',
      endDate: '2026-05-31',
    },
  ],
  mapMarkers: [
    {
      id: 'm1',
      name: null,
      description: null,
      lat: 1,
      lng: 2,
      type: MapMarkerType.SECTOR,
    },
  ],
  condicasterCragId: null,
  condicasterCragName: null,
};

describe('Sector', () => {
  it('deserializes the crag, areas and router link', () => {
    const sector = Sector.deserialize(payload);
    expect(sector.crag?.slug).toBe('frankenjura');
    expect(sector.routerLink).toBe('/topo/frankenjura/west-wall');
    expect(sector.areas.map((a) => a.slug)).toEqual(['block']);
    expect(sector.rulesUpdatedAt).toEqual(new Date('2026-03-01T00:00:00Z'));
    expect(sector.secret).toBe(true);
    expect(sector.areaCount).toBe(5);
    expect(sector.closureSchedules[0].startDate).toBe('2026-05-01');
  });

  it('keeps the grade distribution of a list response', () => {
    const gradeDistribution = {
      BOULDER: { FB: { 20: 1 } },
      SPORT: {},
      TRAD: {},
    };
    expect(
      Sector.deserialize({ ...payload, gradeDistribution }).gradeDistribution,
    ).toEqual(gradeDistribution);
    expect(Sector.deserialize(payload).gradeDistribution).toBeNull();
  });

  it('has no router link without a crag', () => {
    const sector = Sector.deserialize({ ...payload, crag: null });
    expect(sector.crag).toBeNull();
    expect(sector.routerLink).toBeNull();
  });

  it('defaults optional fields', () => {
    const sector = Sector.deserialize({ id: 's1', slug: 's' });
    expect(sector.publicationStatus).toBe('published');
    expect(sector.areas).toBeNull();
    expect(sector.mapMarkers).toBeNull();
    expect(sector.hasCondicaster).toBe(false);
  });

  it('round-trips into the body sector_args expects', () => {
    const body = Sector.serialize(Sector.deserialize(payload));
    expect(sentKeys(body)).toEqual(SECTOR_ARGS);
    expect(body).toMatchObject({
      name: 'West wall',
      secret: true,
      portraitImage: null,
      rulesTitle: null,
      closureSchedules: [
        {
          id: null,
          scheduleType: ClosureScheduleType.FIXED,
          reason: null,
          startDate: '2026-05-01',
          endDate: '2026-05-31',
        },
      ],
    });
    expect(body.mapMarkers[0]).toMatchObject({
      lat: 1,
      lng: 2,
      type: 'SECTOR',
    });
  });
});
