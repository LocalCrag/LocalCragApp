import {
  HTTP_INTERCEPTORS,
  HttpClient,
  provideHttpClient,
  withInterceptorsFromDi,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { vi } from 'vitest';
import { User } from '../../models/user';
import { initialAuthState } from '../../ngrx/reducers/auth.reducers';
import {
  InstanceSettingsState,
  initialInstanceSettingsState,
} from '../../ngrx/reducers/instance-settings.reducers';
import { AppNotificationsService } from '../../services/core/app-notifications.service';
import { TopoPointsInterceptor } from './topo-points.interceptor';

const url = '/api/lines';

function state(
  moderator: boolean,
  settings: Partial<InstanceSettingsState> = {},
) {
  return {
    auth: {
      ...initialAuthState,
      authResolved: true,
      user: Object.assign(new User(), { id: 'user-1', moderator }),
    },
    instanceSettings: {
      ...initialInstanceSettingsState,
      loaded: true,
      moderatorGameEnabled: true,
      ...settings,
    },
  };
}

describe('TopoPointsInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let store: MockStore;
  let toast: ReturnType<typeof vi.fn>;

  function setup(initialState = state(true)) {
    toast = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        provideMockStore({ initialState }),
        { provide: AppNotificationsService, useValue: { toast } },
        {
          provide: HTTP_INTERCEPTORS,
          useClass: TopoPointsInterceptor,
          multi: true,
        },
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    store = TestBed.inject(MockStore);
  }

  function save(delta: string | null) {
    const received: unknown[] = [];
    http.post(url, {}).subscribe((body) => received.push(body));
    backend
      .expectOne(url)
      .flush(
        { id: 'line-1' },
        { headers: delta === null ? {} : { 'X-Topo-Points-Delta': delta } },
      );
    return received;
  }

  afterEach(() => backend.verify());

  it('toasts gained points for a moderator', () => {
    setup();

    expect(save('5')).toEqual([{ id: 'line-1' }]);
    expect(toast).toHaveBeenCalledWith('TOPO_POINTS_GAINED', {}, { points: 5 });
  });

  it('toasts lost points as a positive number', () => {
    setup();

    save('-3');

    expect(toast).toHaveBeenCalledWith('TOPO_POINTS_LOST', {}, { points: 3 });
  });

  it.each([
    ['there is no delta header', null],
    ['the delta is zero', '0'],
    ['the delta is not a number', 'abc'],
  ])('stays quiet when %s', (_name, delta) => {
    setup();

    save(delta);

    expect(toast).not.toHaveBeenCalled();
  });

  it.each([
    ['the user is not a moderator', state(false)],
    ['the moderator game is off', state(true, { moderatorGameEnabled: false })],
    ['the settings have not loaded', state(true, { loaded: false })],
  ])('stays quiet when %s', (_name, initialState) => {
    setup(initialState);

    save('5');

    expect(toast).not.toHaveBeenCalled();
  });

  it('follows the current role and settings', () => {
    setup(state(false));
    save('5');
    expect(toast).not.toHaveBeenCalled();

    store.setState(state(true));
    save('2');

    expect(toast).toHaveBeenCalledWith('TOPO_POINTS_GAINED', {}, { points: 2 });
  });

  it('does not toast for failed requests', () => {
    setup();
    http.post(url, {}).subscribe({ error: () => undefined });

    backend.expectOne(url).flush(null, {
      status: 400,
      statusText: 'Bad Request',
      headers: { 'X-Topo-Points-Delta': '5' },
    });

    expect(toast).not.toHaveBeenCalled();
  });
});
