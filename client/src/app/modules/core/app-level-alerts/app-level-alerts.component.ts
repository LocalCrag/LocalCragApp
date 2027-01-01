import { Component, OnInit, ViewEncapsulation, inject } from '@angular/core';
import {
  catchError,
  combineLatest,
  distinctUntilChanged,
  EMPTY,
  merge,
  Observable,
  of,
  switchMap,
} from 'rxjs';
import { select, Store } from '@ngrx/store';
import { AppState } from '../../../ngrx/reducers';

import { selectIsLoggedIn } from '../../../ngrx/selectors/auth.selectors';
import { TranslocoDirective } from '@jsverse/transloco';
import { AsyncPipe } from '@angular/common';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideX } from '@ng-icons/lucide';
import { HlmButton } from '@spartan-ng/helm/button';
import { AppAlertsService } from '../../../services/crud/app-alerts.service';
import { AppAlertDismissalService } from '../../../services/crud/app-alert-dismissal.service';
import { AppAlert } from '../../../models/app-alert';

@Component({
  selector: 'lc-app-level-alerts',
  templateUrl: './app-level-alerts.component.html',
  styleUrl: './app-level-alerts.component.scss',
  encapsulation: ViewEncapsulation.None,
  imports: [TranslocoDirective, AsyncPipe, HlmButton, NgIcon],
  providers: [provideIcons({ lucideX })],
})
export class AppLevelAlertsComponent implements OnInit {
  public adminAlerts$: Observable<AppAlert[]>;

  private store = inject<Store<AppState>>(Store);
  private appAlertsService = inject(AppAlertsService);
  private appAlertDismissalService = inject(AppAlertDismissalService);

  ngOnInit(): void {
    this.adminAlerts$ = combineLatest([
      merge(of(undefined), this.appAlertsService.alertsChanged$),
      this.store.pipe(select(selectIsLoggedIn), distinctUntilChanged()),
    ]).pipe(
      switchMap(() =>
        this.appAlertsService.getActiveAlerts().pipe(
          // A failed request must not end the stream: the alerts are loaded
          // again on the next login, logout or alert change.
          catchError(() => EMPTY),
        ),
      ),
      switchMap((alerts) =>
        this.appAlertDismissalService.filterVisibleAlerts(alerts),
      ),
    );
  }

  public dismissAdminAlert(alert: AppAlert) {
    this.appAlertDismissalService.dismiss(alert).subscribe(() => {
      this.appAlertsService.notifyAlertsChanged();
    });
  }
}
