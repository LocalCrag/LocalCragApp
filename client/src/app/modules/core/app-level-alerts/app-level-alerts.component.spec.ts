import { TestBed } from '@angular/core/testing';
import { provideMockStore } from '@ngrx/store/testing';
import { Observable, of, Subject, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AppAlert } from '../../../models/app-alert';
import { selectIsLoggedIn } from '../../../ngrx/selectors/auth.selectors';
import { AppAlertDismissalService } from '../../../services/crud/app-alert-dismissal.service';
import { AppAlertsService } from '../../../services/crud/app-alerts.service';
import { AppLevelAlertsComponent } from './app-level-alerts.component';

describe('AppLevelAlertsComponent', () => {
  it('loads the alerts again after a failed request', () => {
    const alert = { id: 'alert-1' } as AppAlert;
    const alertsChanged = new Subject<void>();
    const getActiveAlerts = vi.fn<() => Observable<AppAlert[]>>();
    getActiveAlerts.mockReturnValueOnce(throwError(() => new Error('offline')));
    getActiveAlerts.mockReturnValue(of([alert]));
    TestBed.configureTestingModule({
      imports: [AppLevelAlertsComponent],
      providers: [
        provideMockStore({
          selectors: [{ selector: selectIsLoggedIn, value: false }],
        }),
        {
          provide: AppAlertsService,
          useValue: {
            alertsChanged$: alertsChanged.asObservable(),
            getActiveAlerts,
          },
        },
        {
          provide: AppAlertDismissalService,
          useValue: { filterVisibleAlerts: (alerts: AppAlert[]) => of(alerts) },
        },
      ],
    });
    // Only the alert stream is under test.
    TestBed.overrideComponent(AppLevelAlertsComponent, {
      set: { template: '', imports: [], providers: [] },
    });
    const component = TestBed.createComponent(
      AppLevelAlertsComponent,
    ).componentInstance;
    component.ngOnInit();
    const shown: AppAlert[][] = [];
    const failed = vi.fn();
    component.adminAlerts$.subscribe({
      next: (alerts) => shown.push(alerts),
      error: failed,
    });

    alertsChanged.next();

    expect(failed).not.toHaveBeenCalled();
    expect(getActiveAlerts).toHaveBeenCalledTimes(2);
    expect(shown).toEqual([[alert]]);
  });
});
