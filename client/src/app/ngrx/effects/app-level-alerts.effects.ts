import { Injectable, inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import { AppState } from '../reducers';
import { tap } from 'rxjs/operators';
import {
  checkShowCookieAlert,
  cookiesAccepted,
  showCookieAlert,
} from '../actions/app-level-alerts.actions';
import { toastNotification } from '../actions/notifications.actions';
import { isLocalStorageAccessDenied } from '../../utility/local-storage';
import {
  readTrackingConsent,
  TRACKING_CONSENT_VERSION,
  TrackingConsentService,
  writeTrackingConsent,
} from '../../services/core/tracking-consent.service';

/**
 * Declares effects for the app level alerts.
 */
@Injectable()
export class AppLevelAlertsEffects {
  private actions$ = inject(Actions);
  private store = inject<Store<AppState>>(Store);
  private tracking = inject(TrackingConsentService);

  /**
   * Checks the local storage for a flag indicating that the cookie alerts was already seen and accepted.
   * If it's not there, the alert is shown by dispatching a show action.
   */
  onCheckShowCookieAlert = createEffect(
    () =>
      this.actions$.pipe(
        ofType(checkShowCookieAlert),
        tap(() => {
          // A blocked document cannot store consent. The storage-access banner
          // explains that; the cookie alert would reappear on every load.
          if (isLocalStorageAccessDenied()) {
            return;
          }
          if (readTrackingConsent() == null) {
            this.store.dispatch(showCookieAlert());
          }
        }),
      ),
    { dispatch: false },
  );

  /**
   * Sets the local storage flag which stores that the cookie alerts was seen and accepted.
   */
  onCookiesAccepted = createEffect(
    () =>
      this.actions$.pipe(
        ofType(cookiesAccepted),
        tap((action) => {
          writeTrackingConsent({
            version: TRACKING_CONSENT_VERSION,
            errorTracking: action.errorTracking,
            analytics: action.analytics,
          });
          this.tracking.apply();
          this.store.dispatch(toastNotification('COOKIES_ALLOWED'));
        }),
      ),
    { dispatch: false },
  );
}
