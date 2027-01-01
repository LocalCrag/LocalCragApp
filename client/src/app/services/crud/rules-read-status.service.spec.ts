import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Action } from '@ngrx/store';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { provideMockActions } from '@ngrx/effects/testing';
import { Subject } from 'rxjs';
import { ApiService } from '../core/api.service';
import { selectIsLoggedIn } from '../../ngrx/selectors/auth.selectors';
import {
  autoLoginFailed,
  newAuthCredentials,
} from '../../ngrx/actions/auth.actions';
import {
  RulesReadStatusEntry,
  RulesReadStatusService,
} from './rules-read-status.service';

const STORAGE_KEY = 'rulesReadStatusV2';

describe('RulesReadStatusService', () => {
  let actions$: Subject<Action>;
  let store: MockStore;
  let httpMock: HttpTestingController;
  let api: ApiService;

  function setup(loggedIn: boolean): RulesReadStatusService {
    actions$ = new Subject<Action>();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideMockStore({
          selectors: [{ selector: selectIsLoggedIn, value: loggedIn }],
        }),
        provideMockActions(() => actions$),
      ],
    });
    store = TestBed.inject(MockStore);
    httpMock = TestBed.inject(HttpTestingController);
    api = TestBed.inject(ApiService);
    return TestBed.inject(RulesReadStatusService);
  }

  function stored(): Record<
    string,
    { readAt: string; acknowledgedUpdatedAt: string | null }
  > {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
  }

  beforeEach(() => localStorage.removeItem(STORAGE_KEY));

  afterEach(() => {
    httpMock.verify();
    localStorage.removeItem(STORAGE_KEY);
    vi.useRealTimers();
  });

  describe('anonymous', () => {
    it('waits for auto-login to fail, then reads localStorage only', () => {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          'Crag:c1': {
            readAt: '2026-01-02T10:00:00',
            acknowledgedUpdatedAt: '2026-01-01T09:00:00',
          },
        }),
      );
      const service = setup(false);
      const results: (RulesReadStatusEntry | null)[] = [];
      service.getStatus('Crag', 'c1').subscribe((s) => results.push(s));
      expect(results).toEqual([]);

      actions$.next(autoLoginFailed());

      expect(results).toEqual([
        {
          readAt: new Date('2026-01-02T10:00:00Z'),
          acknowledgedUpdatedAt: new Date('2026-01-01T09:00:00Z'),
        },
      ]);
      httpMock.expectNone(api.account.getRulesReadStatus());
    });

    it('returns null for unknown entities', () => {
      const service = setup(false);
      let result: RulesReadStatusEntry | null | undefined;
      service.getStatus('Sector', 'x').subscribe((s) => (result = s));
      actions$.next(autoLoginFailed());
      expect(result).toBeNull();
    });

    it('ignores corrupt storage', () => {
      localStorage.setItem(STORAGE_KEY, '{broken');
      const service = setup(false);
      let result: RulesReadStatusEntry | null | undefined;
      service.getStatus('Crag', 'c1').subscribe((s) => (result = s));
      actions$.next(autoLoginFailed());
      expect(result).toBeNull();
    });

    it('skips stored rows with an invalid readAt and uses the epoch for a missing acknowledgement', () => {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          'Crag:bad': { readAt: 'nope', acknowledgedUpdatedAt: null },
          'Crag:ok': {
            readAt: '2026-01-02T10:00:00Z',
            acknowledgedUpdatedAt: null,
          },
        }),
      );
      const service = setup(false);
      const results: Record<string, RulesReadStatusEntry | null> = {};
      service.getStatus('Crag', 'bad').subscribe((s) => (results['bad'] = s));
      service.getStatus('Crag', 'ok').subscribe((s) => (results['ok'] = s));
      actions$.next(autoLoginFailed());
      expect(results['bad']).toBeNull();
      expect(results['ok']?.acknowledgedUpdatedAt).toEqual(new Date(0));
    });

    it('falls back to the current login state after the timeout', () => {
      vi.useFakeTimers();
      const service = setup(false);
      let result: RulesReadStatusEntry | null | undefined;
      service.getStatus('Crag', 'c1').subscribe((s) => (result = s));
      expect(result).toBeUndefined();
      vi.advanceTimersByTime(3000);
      expect(result).toBeNull();
    });

    it('persists markRead locally without calling the API', () => {
      const service = setup(false);
      let done = false;
      service
        .markRead([
          {
            entityType: 'Region',
            entityId: 'r1',
            acknowledgedUpdatedAt: new Date('2026-03-01T00:00:00Z'),
          },
        ])
        .subscribe(() => (done = true));
      actions$.next(autoLoginFailed());

      expect(done).toBe(true);
      expect(stored()['Region:r1'].acknowledgedUpdatedAt).toBe(
        '2026-03-01T00:00:00.000Z',
      );
      httpMock.expectNone(api.account.markRulesRead());

      let status: RulesReadStatusEntry | null = null;
      service.getStatus('Region', 'r1').subscribe((s) => (status = s));
      expect(status!.acknowledgedUpdatedAt).toEqual(
        new Date('2026-03-01T00:00:00Z'),
      );
    });

    it('completes immediately for an empty markRead', () => {
      const service = setup(false);
      let done = false;
      service.markRead([]).subscribe(() => (done = true));
      expect(done).toBe(true);
      expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    });

    it('loads storage only once per service lifetime', () => {
      const service = setup(false);
      service.getStatus('Crag', 'c1').subscribe();
      actions$.next(autoLoginFailed());
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          'Crag:c1': {
            readAt: '2026-01-02T10:00:00Z',
            acknowledgedUpdatedAt: null,
          },
        }),
      );
      let result: RulesReadStatusEntry | null | undefined;
      service.getStatus('Crag', 'c1').subscribe((s) => (result = s));
      expect(result).toBeNull();
    });
  });

  describe('logged in', () => {
    it('merges account rows over localStorage and writes them back', () => {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          'Crag:local': {
            readAt: '2026-01-01T00:00:00Z',
            acknowledgedUpdatedAt: null,
          },
          'Crag:c1': {
            readAt: '2026-01-01T00:00:00Z',
            acknowledgedUpdatedAt: '2025-01-01T00:00:00Z',
          },
        }),
      );
      const service = setup(true);
      let result: RulesReadStatusEntry | null | undefined;
      service.getStatus('Crag', 'c1').subscribe((s) => (result = s));

      const req = httpMock.expectOne(api.account.getRulesReadStatus());
      expect(req.request.method).toBe('GET');
      req.flush([
        {
          entityType: 'Crag',
          entityId: 'c1',
          readAt: '2026-02-01T12:00:00',
          acknowledgedRulesUpdatedAt: '2026-01-15T08:00:00',
        },
      ]);

      expect(result).toEqual({
        readAt: new Date('2026-02-01T12:00:00Z'),
        acknowledgedUpdatedAt: new Date('2026-01-15T08:00:00Z'),
      });
      const persisted = stored();
      expect(Object.keys(persisted).sort()).toEqual(['Crag:c1', 'Crag:local']);
      expect(persisted['Crag:c1'].acknowledgedUpdatedAt).toBe(
        '2026-01-15T08:00:00.000Z',
      );
    });

    it('keeps localStorage data when the account API fails', () => {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          'Sector:s1': {
            readAt: '2026-01-01T00:00:00Z',
            acknowledgedUpdatedAt: null,
          },
        }),
      );
      const service = setup(true);
      let result: RulesReadStatusEntry | null | undefined;
      service.getStatus('Sector', 's1').subscribe((s) => (result = s));
      httpMock
        .expectOne(api.account.getRulesReadStatus())
        .flush(null, { status: 500, statusText: 'Server Error' });
      expect(result?.readAt).toEqual(new Date('2026-01-01T00:00:00Z'));
    });

    it('posts each entity with the acknowledged version', () => {
      const service = setup(true);
      let done = false;
      service
        .markRead([
          {
            entityType: 'Crag',
            entityId: 'c1',
            acknowledgedUpdatedAt: new Date('2026-04-01T00:00:00Z'),
          },
          { entityType: 'Sector', entityId: 's1', acknowledgedUpdatedAt: null },
        ])
        .subscribe(() => (done = true));
      httpMock.expectOne(api.account.getRulesReadStatus()).flush([]);

      const posts = httpMock.match(
        (r) => r.method === 'POST' && r.url === api.account.markRulesRead(),
      );
      expect(posts.map((p) => p.request.body)).toEqual([
        {
          entityType: 'Crag',
          entityId: 'c1',
          acknowledgedRulesUpdatedAt: '2026-04-01T00:00:00.000Z',
        },
        {
          entityType: 'Sector',
          entityId: 's1',
          acknowledgedRulesUpdatedAt: new Date(0).toISOString(),
        },
      ]);
      expect(done).toBe(false);
      posts[0].flush(null);
      posts[1].flush(null, { status: 500, statusText: 'Server Error' });
      expect(done).toBe(true);
      expect(Object.keys(stored()).sort()).toEqual(['Crag:c1', 'Sector:s1']);
    });

    it('loads the account rows once auto-login resolves', () => {
      const service = setup(false);
      service.getStatus('Crag', 'c1').subscribe();
      httpMock.expectNone(api.account.getRulesReadStatus());
      store.overrideSelector(selectIsLoggedIn, true);
      store.refreshState();
      httpMock.expectOne(api.account.getRulesReadStatus()).flush([]);
    });

    it('loads the account rows after logging in once the first load resolved as logged out', () => {
      const service = setup(false);
      const results: (RulesReadStatusEntry | null)[] = [];
      service.getStatus('Crag', 'c1').subscribe((s) => results.push(s));
      actions$.next(autoLoginFailed());
      expect(results).toEqual([null]);
      httpMock.expectNone(api.account.getRulesReadStatus());

      // The visitor logs in within the app, without a page reload.
      store.overrideSelector(selectIsLoggedIn, true);
      store.refreshState();
      service.getStatus('Crag', 'c1').subscribe((s) => results.push(s));
      httpMock.expectOne(api.account.getRulesReadStatus()).flush([
        {
          entityType: 'Crag',
          entityId: 'c1',
          readAt: '2026-02-01T12:00:00',
          acknowledgedRulesUpdatedAt: '2026-01-15T08:00:00',
        },
      ]);
      expect(results[1]).toEqual({
        readAt: new Date('2026-02-01T12:00:00Z'),
        acknowledgedUpdatedAt: new Date('2026-01-15T08:00:00Z'),
      });

      // The account rows are then loaded only once.
      service.getStatus('Crag', 'c1').subscribe((s) => results.push(s));
      httpMock.expectNone(api.account.getRulesReadStatus());
      expect(results[2]).toEqual(results[1]);
    });

    it('loads the account rows when newAuthCredentials arrives', () => {
      const service = setup(false);
      service.getStatus('Crag', 'c1').subscribe();
      actions$.next(newAuthCredentials({} as never));
      httpMock.expectOne(api.account.getRulesReadStatus()).flush([]);
    });
  });
});
