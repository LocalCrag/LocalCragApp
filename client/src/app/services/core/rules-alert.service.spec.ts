import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  NavigationEnd,
  Router,
  RoutesRecognized,
} from '@angular/router';
import { Observable, of, Subject } from 'rxjs';
import { Crag } from '../../models/crag';
import { Region } from '../../models/region';
import { Sector } from '../../models/sector';
import {
  RulesEntityType,
  RulesReadStatusEntry,
  RulesReadStatusRef,
  RulesReadStatusService,
} from '../crud/rules-read-status.service';
import { RulesAlertService, RulesAlertState } from './rules-alert.service';

function makeRoot(path: string): ActivatedRouteSnapshot {
  const child = {
    data: {},
    children: [],
    outlet: 'primary',
    routeConfig: { path, loadComponent: () => Promise.resolve(null) },
    pathFromRoot: [{ routeConfig: { path: '' } }, { routeConfig: { path } }],
  } as unknown as ActivatedRouteSnapshot;
  return {
    data: {},
    children: [child],
    outlet: 'primary',
    routeConfig: null,
    pathFromRoot: [{ routeConfig: { path: '' } }],
  } as unknown as ActivatedRouteSnapshot;
}

function entity<T extends Crag | Sector | Region>(
  model: T,
  id: string,
  rulesTitle: string | null,
  rulesUpdatedAt: Date | null = new Date('2026-05-01T00:00:00Z'),
  rules = `<p>Rules of ${id}</p>`,
): T {
  model.id = id;
  model.name = `Name ${id}`;
  model.rules = rules;
  model.rulesTitle = rulesTitle;
  model.rulesUpdatedAt = rulesUpdatedAt;
  return model;
}

describe('RulesAlertService', () => {
  let service: RulesAlertService;
  let routerEvents: Subject<unknown>;
  let routerStateRoot: ActivatedRouteSnapshot;
  let statuses: Map<string, RulesReadStatusEntry | null>;
  let statusSubjects: Map<string, Subject<RulesReadStatusEntry | null>> | null;
  let markReadCalls: RulesReadStatusRef[][];

  beforeEach(() => {
    routerEvents = new Subject();
    routerStateRoot = makeRoot('topo/:crag-slug');
    statuses = new Map();
    statusSubjects = null;
    markReadCalls = [];

    const fakeReadStatus = {
      getStatus: (
        type: RulesEntityType,
        id: string,
      ): Observable<RulesReadStatusEntry | null> => {
        const key = `${type}:${id}`;
        if (statusSubjects) {
          const subject = new Subject<RulesReadStatusEntry | null>();
          statusSubjects.set(key, subject);
          return subject;
        }
        return of(statuses.get(key) ?? null);
      },
      markRead: (refs: RulesReadStatusRef[]) => {
        markReadCalls.push(refs);
        return of(void 0);
      },
    };

    TestBed.configureTestingModule({
      providers: [
        { provide: RulesReadStatusService, useValue: fakeReadStatus },
        {
          provide: Router,
          useValue: {
            events: routerEvents.asObservable(),
            routerState: {
              get snapshot() {
                return { root: routerStateRoot };
              },
            },
          },
        },
      ],
    });
    service = TestBed.inject(RulesAlertService);
  });

  function state(): RulesAlertState {
    let current: RulesAlertState = { alerts: [] };
    service.state$.subscribe((s) => (current = s)).unsubscribe();
    return current;
  }

  it('shows one alert per emphasized unread ancestor, sector first', () => {
    service.setContext({
      region: entity(new Region(), 'r1', 'Region rules'),
      crag: entity(new Crag(), 'c1', 'Crag rules'),
      sector: entity(new Sector(), 's1', 'Sector rules'),
    });
    const alerts = state().alerts;
    expect(alerts.map((a) => [a.level, a.entityType, a.entityId])).toEqual([
      ['sector', 'Sector', 's1'],
      ['crag', 'Crag', 'c1'],
      ['region', 'Region', 'r1'],
    ]);
    expect(alerts[1]).toEqual({
      entityType: 'Crag',
      entityId: 'c1',
      level: 'crag',
      alertTitle: 'Crag rules',
      entityName: 'Name c1',
      rules: '<p>Rules of c1</p>',
      updatedAt: new Date('2026-05-01T00:00:00Z'),
      updatedSinceLastView: false,
    });
  });

  it('skips ancestors without rules or without a rules title', () => {
    service.setContext({
      crag: entity(new Crag(), 'c1', null),
      sector: entity(new Sector(), 's1', 'Title', null, ''),
    });
    expect(state().alerts).toEqual([]);
  });

  it('hides acknowledged rules and flags updated ones', () => {
    statuses.set('Crag:c1', {
      readAt: new Date('2026-06-01T00:00:00Z'),
      acknowledgedUpdatedAt: new Date('2026-05-01T00:00:00Z'),
    });
    statuses.set('Sector:s1', {
      readAt: new Date('2026-04-01T00:00:00Z'),
      acknowledgedUpdatedAt: new Date('2026-04-01T00:00:00Z'),
    });
    service.setContext({
      crag: entity(new Crag(), 'c1', 'Crag rules'),
      sector: entity(new Sector(), 's1', 'Sector rules'),
    });
    const alerts = state().alerts;
    expect(alerts.length).toBe(1);
    expect(alerts[0].entityId).toBe('s1');
    expect(alerts[0].updatedSinceLastView).toBe(true);
  });

  it('does not reload for the same context', () => {
    const getStatus = vi.spyOn(
      TestBed.inject(RulesReadStatusService),
      'getStatus',
    );
    const crag = entity(new Crag(), 'c1', 'Crag rules');
    service.setContext({ crag });
    service.setContext({ crag });
    expect(getStatus).toHaveBeenCalledTimes(1);
  });

  it('drops results of a superseded context', () => {
    statusSubjects = new Map();
    service.setContext({ crag: entity(new Crag(), 'c1', 'Old') });
    const first = statusSubjects.get('Crag:c1')!;
    service.setContext({ crag: entity(new Crag(), 'c2', 'New') });
    const second = statusSubjects.get('Crag:c2')!;

    second.next(null);
    second.complete();
    first.next(null);
    first.complete();

    expect(state().alerts.map((a) => a.entityId)).toEqual(['c2']);
  });

  it('markRead acknowledges the current rules version and removes the alert', () => {
    const updatedAt = new Date('2026-05-01T00:00:00Z');
    service.setContext({
      crag: entity(new Crag(), 'c1', 'Crag rules', updatedAt),
      sector: entity(new Sector(), 's1', 'Sector rules', updatedAt),
    });
    service.markRead('Crag', 'c1');
    expect(markReadCalls).toEqual([
      [
        {
          entityType: 'Crag',
          entityId: 'c1',
          acknowledgedUpdatedAt: updatedAt,
        },
      ],
    ]);
    expect(state().alerts.map((a) => a.entityId)).toEqual(['s1']);
  });

  it('markRead ignores entities outside the current context', () => {
    service.setContext({ crag: entity(new Crag(), 'c1', 'Crag rules') });
    service.markRead('Crag', 'other');
    expect(markReadCalls).toEqual([]);
    expect(state().alerts.length).toBe(1);
  });

  it('markEntityRead persists and removes a matching alert', () => {
    service.setContext({ crag: entity(new Crag(), 'c1', 'Crag rules') });
    const ack = new Date('2026-05-01T00:00:00Z');
    service.markEntityRead('Crag', 'c1', ack);
    expect(markReadCalls).toEqual([
      [{ entityType: 'Crag', entityId: 'c1', acknowledgedUpdatedAt: ack }],
    ]);
    expect(state().alerts).toEqual([]);
  });

  it('clears alerts when the page host changes', () => {
    service.setContext({ crag: entity(new Crag(), 'c1', 'Crag rules') });
    routerEvents.next(
      new RoutesRecognized(1, '/news', '/news', {
        root: makeRoot('news'),
      } as never),
    );
    expect(state().alerts).toEqual([]);
  });

  it('keeps alerts for navigations within the same page host', () => {
    service.setContext({ crag: entity(new Crag(), 'c1', 'Crag rules') });
    routerEvents.next(
      new RoutesRecognized(1, '/topo/a', '/topo/a', {
        root: makeRoot('topo/:crag-slug'),
      } as never),
    );
    expect(state().alerts.length).toBe(1);
  });

  it('tracks the page host after NavigationEnd', () => {
    routerStateRoot = makeRoot('news');
    routerEvents.next(new NavigationEnd(1, '/news', '/news'));
    service.setContext({ crag: entity(new Crag(), 'c1', 'Crag rules') });
    routerEvents.next(
      new RoutesRecognized(2, '/news', '/news', {
        root: makeRoot('news'),
      } as never),
    );
    expect(state().alerts.length).toBe(1);
  });
});
