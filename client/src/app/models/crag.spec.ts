import { MapMarkerType } from '../enums/map-marker-type';
import { ClosureScheduleType } from './closure-schedule';
import { Crag } from './crag';

/** Keys of `CragArgsSchema` in server/src/webargs_schemas/crag_args.py. */
const CRAG_ARGS = [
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
/** Keys of `map_marker_args` in server/src/webargs_schemas/map_marker_args.py. */
const MAP_MARKER_ARGS = ['description', 'id', 'lat', 'lng', 'name', 'type'];

/** Keys that survive `JSON.stringify`, i.e. what the server actually receives. */
const sentKeys = (body: object) =>
  Object.keys(JSON.parse(JSON.stringify(body))).sort();

const payload = {
  id: 'c1',
  timeCreated: '2026-01-02T10:00:00',
  timeUpdated: '2026-01-03T10:00:00',
  slug: 'frankenjura',
  orderIndex: 2,
  name: 'Frankenjura',
  description: '<p>Desc</p>',
  shortDescription: 'Short',
  rules: '<p>Rules</p>',
  rulesTitle: 'Rules!',
  rulesUpdatedAt: '2026-04-01T12:00:00',
  secret: false,
  publicationStatus: 'draft',
  portraitImage: { id: 'img1', filename: 'p.jpg', width: 1, height: 1 },
  lineCount: 10,
  ascentCount: 11,
  imageCount: 12,
  commentCount: 13,
  sectorCount: 14,
  taskCount: 2,
  closed: true,
  closureIsPermanent: false,
  closedReasons: ['Nesting'],
  closureSchedules: [
    {
      id: 's1',
      scheduleType: ClosureScheduleType.ANNUAL,
      reason: 'Birds',
      startMonth: 2,
      startDay: 1,
      endMonth: 6,
      endDay: 30,
    },
  ],
  mapMarkers: [
    {
      id: 'mm1',
      name: 'Parking',
      description: null,
      lat: 49.7,
      lng: 11.3,
      type: MapMarkerType.PARKING,
    },
  ],
  condicasterCragId: 77,
  condicasterCragName: 'FJ',
  hasCondicaster: true,
  condiscore: 0.8,
};

describe('Crag', () => {
  it('deserializes fields, mixins, dates and the router link', () => {
    const crag = Crag.deserialize(payload);
    expect(crag.slug).toBe('frankenjura');
    expect(crag.orderIndex).toBe(2);
    expect(crag.routerLink).toBe('/topo/frankenjura');
    expect(crag.rulesUpdatedAt).toEqual(new Date('2026-04-01T12:00:00Z'));
    expect(crag.timeCreated).toEqual(new Date('2026-01-02T10:00:00Z'));
    expect(crag.publicationStatus).toBe('draft');
    expect(crag.portraitImage.id).toBe('img1');
    expect(crag.closed).toBe(true);
    expect(crag.closedReasons.map((r) => r.reason)).toEqual(['Nesting']);
    expect(crag.closureSchedules[0].startMonth).toBe(2);
    expect(crag.mapMarkers[0].coordinates).toEqual({ lat: 49.7, lng: 11.3 });
    expect(crag.condicasterCragId).toBe(77);
    expect(crag.hasCondicaster).toBe(true);
    expect(crag.condiscore).toBe(0.8);
    expect(crag.sectorCount).toBe(14);
  });

  it('keeps the grade distribution of a list response', () => {
    const gradeDistribution = {
      BOULDER: { FB: { 20: 1 } },
      SPORT: {},
      TRAD: {},
    };
    expect(
      Crag.deserialize({ ...payload, gradeDistribution }).gradeDistribution,
    ).toEqual(gradeDistribution);
    expect(Crag.deserialize(payload).gradeDistribution).toBeNull();
  });

  it('defaults optional fields', () => {
    const crag = Crag.deserialize({ id: 'c1', slug: 'x', name: 'X' });
    expect(crag.publicationStatus).toBe('published');
    expect(crag.rulesTitle).toBeNull();
    expect(crag.rulesUpdatedAt).toBeNull();
    expect(crag.portraitImage).toBeNull();
    expect(crag.sectors).toBeNull();
    expect(crag.mapMarkers).toBeNull();
    expect(crag.closureSchedules).toEqual([]);
    expect(crag.closureIsPermanent).toBe(false);
    expect(crag.condicasterCragId).toBeNull();
    expect(crag.hasCondicaster).toBe(false);
    expect(crag.condiscore).toBeNull();
  });

  it('has no router link for the placeholder crag', () => {
    expect(Crag.deserialize({ slug: '_default' }).routerLink).toBeNull();
  });

  it('deserializes nested sectors with their crag link', () => {
    const crag = Crag.deserialize({
      ...payload,
      sectors: [{ id: 's1', slug: 'wall', name: 'Wall' }],
    });
    expect(crag.sectors.map((s) => s.name)).toEqual(['Wall']);
  });

  it('round-trips into the body crag_args expects', () => {
    const body = Crag.serialize(Crag.deserialize(payload));
    expect(sentKeys(body)).toEqual(CRAG_ARGS);
    expect(body).toMatchObject({
      name: 'Frankenjura',
      description: '<p>Desc</p>',
      shortDescription: 'Short',
      rules: '<p>Rules</p>',
      rulesTitle: 'Rules!',
      secret: false,
      portraitImage: 'img1',
      condicasterCragId: 77,
      condicasterCragName: 'FJ',
      closureSchedules: [
        {
          id: 's1',
          scheduleType: ClosureScheduleType.ANNUAL,
          reason: 'Birds',
          startMonth: 2,
          startDay: 1,
          endMonth: 6,
          endDay: 30,
        },
      ],
    });
    expect(body.mapMarkers).toHaveLength(1);
    for (const marker of body.mapMarkers) {
      expect(MAP_MARKER_ARGS).toEqual(expect.arrayContaining(sentKeys(marker)));
      expect(marker).toMatchObject({ id: 'mm1', lat: 49.7, lng: 11.3 });
    }
  });
});
