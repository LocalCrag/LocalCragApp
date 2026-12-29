import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideMockStore } from '@ngrx/store/testing';
import { AppAlert } from '../../models/app-alert';
import { selectIsLoggedIn } from '../../ngrx/selectors/auth.selectors';
import { ApiService } from '../core/api.service';
import { AppAlertDismissalService } from './app-alert-dismissal.service';

const KEY = 'appAlertDismissalsV1';

function alert(id: string, timeUpdated: Date | null): AppAlert {
  const a = new AppAlert();
  a.id = id;
  a.timeUpdated = timeUpdated as Date;
  return a;
}

describe('AppAlertDismissalService', () => {
  let httpMock: HttpTestingController;
  let api: ApiService;

  function setup(loggedIn: boolean): AppAlertDismissalService {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideMockStore({
          selectors: [{ selector: selectIsLoggedIn, value: loggedIn }],
        }),
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    api = TestBed.inject(ApiService);
    return TestBed.inject(AppAlertDismissalService);
  }

  function visible(service: AppAlertDismissalService, alerts: AppAlert[]) {
    let result: AppAlert[] = [];
    service.filterVisibleAlerts(alerts).subscribe((r) => (result = r));
    return result.map((a) => a.id);
  }

  beforeEach(() => localStorage.removeItem(KEY));
  afterEach(() => {
    httpMock.verify();
    localStorage.removeItem(KEY);
    vi.useRealTimers();
  });

  describe('anonymous', () => {
    it('hides dismissed alerts until they are updated again', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-06-01T12:00:00Z'));
      const service = setup(false);
      const a = alert('a', new Date('2026-05-01T00:00:00Z'));
      const b = alert('b', null);

      service.dismiss(a).subscribe();
      service.dismiss(b).subscribe();
      httpMock.expectNone(api.account.markAppAlertDismissed());
      expect(Object.keys(JSON.parse(localStorage.getItem(KEY)!))).toEqual([
        'a',
        'b',
      ]);
      expect(visible(service, [a, b, alert('c', null)])).toEqual(['c']);

      const updated = alert('a', new Date('2026-06-02T00:00:00Z'));
      expect(visible(service, [updated])).toEqual(['a']);
    });

    it('treats corrupt storage as no dismissals', () => {
      localStorage.setItem(KEY, '{nope');
      const service = setup(false);
      expect(visible(service, [alert('a', null)])).toEqual(['a']);
    });

    it('skips stored entries with invalid dates', () => {
      localStorage.setItem(KEY, JSON.stringify({ a: 'garbage' }));
      const service = setup(false);
      expect(visible(service, [alert('a', null)])).toEqual(['a']);
    });

    it('returns an empty list for no alerts', () => {
      const service = setup(false);
      expect(visible(service, [])).toEqual([]);
    });
  });

  describe('logged in', () => {
    it('trusts the server-filtered list', () => {
      localStorage.setItem(KEY, JSON.stringify({ a: '2030-01-01T00:00:00Z' }));
      const service = setup(true);
      expect(visible(service, [alert('a', null)])).toEqual(['a']);
    });

    it('posts the dismissal and swallows errors', () => {
      const service = setup(true);
      let done = false;
      service.dismiss(alert('a', null)).subscribe(() => (done = true));
      const req = httpMock.expectOne(api.account.markAppAlertDismissed());
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ alertId: 'a' });
      req.flush(null, { status: 500, statusText: 'Server Error' });
      expect(done).toBe(true);
      expect(localStorage.getItem(KEY)).toBeNull();
    });
  });
});
