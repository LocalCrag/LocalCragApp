import { Area } from '../../models/area';
import { Crag } from '../../models/crag';
import { Line } from '../../models/line';
import { ModeratorTask } from '../../models/moderator-task';
import { LCObject, ObjectType } from '../../models/object';
import { Region } from '../../models/region';
import { Sector } from '../../models/sector';
import {
  buildModeratorTaskListQuery,
  getModeratorTaskTargetLinks,
} from './moderator-task-target';

function named<T extends Crag | Sector | Area | Line>(
  model: T,
  name: string,
  routerLink: string | null,
): T {
  model.name = name;
  model.routerLink = routerLink;
  return model;
}

function task(objectType: ObjectType, object: LCObject | null): ModeratorTask {
  const t = new ModeratorTask();
  t.objectType = objectType;
  t.object = object as LCObject;
  return t;
}

describe('buildModeratorTaskListQuery', () => {
  it('defaults to 10 per page and sends the scope type', () => {
    expect(
      buildModeratorTaskListQuery({
        scope: { scopeType: ObjectType.Region },
        page: 2,
      }),
    ).toEqual({ 'scope-type': 'Region', page: 2, per_page: 10 });
  });

  it.each([
    [ObjectType.Crag, 'cragSlug', 'crag-slug'],
    [ObjectType.Sector, 'sectorSlug', 'sector-slug'],
    [ObjectType.Area, 'areaSlug', 'area-slug'],
    [ObjectType.Line, 'lineSlug', 'line-slug'],
  ])('sends only the slug for %s scope', (scopeType, key, param) => {
    const params = buildModeratorTaskListQuery({
      scope: {
        scopeType,
        cragSlug: 'c',
        sectorSlug: 's',
        areaSlug: 'a',
        lineSlug: 'l',
        [key]: 'match',
      },
      page: 1,
      perPage: 25,
    });
    const slugParams = Object.keys(params).filter((k) => k.endsWith('-slug'));
    expect(slugParams).toEqual([param]);
    expect(params[param]).toBe('match');
    expect(params['per_page']).toBe(25);
  });

  it('omits a missing slug', () => {
    expect(
      buildModeratorTaskListQuery({
        scope: { scopeType: ObjectType.Crag },
        page: 1,
      }),
    ).not.toHaveProperty('crag-slug');
  });

  it('prefers the unassigned filter over an assignee id', () => {
    const params = buildModeratorTaskListQuery({
      scope: { scopeType: ObjectType.Region },
      page: 1,
      assignedToUnassigned: true,
      assignedToId: 'u1',
    });
    expect(params['assigned-to-unassigned']).toBe('true');
    expect(params).not.toHaveProperty('assigned-to-id');
  });

  it('sends the user filters', () => {
    const params = buildModeratorTaskListQuery({
      scope: { scopeType: ObjectType.Region },
      page: 1,
      assignedToId: 'u1',
      createdById: 'u2',
      finishedById: 'u3',
    });
    expect(params).toMatchObject({
      'assigned-to-id': 'u1',
      'created-by-id': 'u2',
      'finished-by-id': 'u3',
    });
  });
});

describe('getModeratorTaskTargetLinks', () => {
  const region = new Region();
  region.name = 'Region';
  const crag = named(new Crag(), 'Crag', '/topo/crag');
  const sector = named(new Sector(), 'Sector', '/topo/crag/sector');
  sector.crag = crag;
  const area = named(new Area(), 'Area', '/topo/crag/sector/area');
  area.sector = sector;
  const line = named(new Line(), 'Line', '/topo/crag/sector/area/line');
  line.area = area;

  it('returns nothing without a loaded object', () => {
    expect(getModeratorTaskTargetLinks(task(ObjectType.Crag, null))).toEqual(
      [],
    );
  });

  it('links a region task to /topo', () => {
    expect(
      getModeratorTaskTargetLinks(task(ObjectType.Region, region), region),
    ).toEqual([{ name: 'Region', routerLink: '/topo' }]);
  });

  it('builds the full breadcrumb for a line, region first', () => {
    expect(
      getModeratorTaskTargetLinks(task(ObjectType.Line, line), region),
    ).toEqual([
      { name: 'Region', routerLink: '/topo' },
      { name: 'Crag', routerLink: '/topo/crag' },
      { name: 'Sector', routerLink: '/topo/crag/sector' },
      { name: 'Area', routerLink: '/topo/crag/sector/area' },
      { name: 'Line', routerLink: '/topo/crag/sector/area/line' },
    ]);
  });

  it('builds breadcrumbs for crag, sector and area without a region', () => {
    expect(
      getModeratorTaskTargetLinks(task(ObjectType.Crag, crag)).map(
        (l) => l.name,
      ),
    ).toEqual(['Crag']);
    expect(
      getModeratorTaskTargetLinks(task(ObjectType.Sector, sector)).map(
        (l) => l.name,
      ),
    ).toEqual(['Crag', 'Sector']);
    expect(
      getModeratorTaskTargetLinks(task(ObjectType.Area, area)).map(
        (l) => l.name,
      ),
    ).toEqual(['Crag', 'Sector', 'Area']);
  });

  it('skips nodes without a router link', () => {
    const hiddenCrag = named(new Crag(), 'Hidden', null);
    const s = named(new Sector(), 'Sector', '/topo/x/sector');
    s.crag = hiddenCrag;
    expect(
      getModeratorTaskTargetLinks(task(ObjectType.Sector, s)).map(
        (l) => l.name,
      ),
    ).toEqual(['Sector']);
  });

  it('returns nothing when the object does not match the type', () => {
    expect(getModeratorTaskTargetLinks(task(ObjectType.Line, crag))).toEqual(
      [],
    );
    expect(
      getModeratorTaskTargetLinks(task(ObjectType.Ascent, crag), region),
    ).toEqual([]);
  });
});
