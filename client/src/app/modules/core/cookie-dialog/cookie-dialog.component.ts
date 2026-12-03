import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { filter, Observable } from 'rxjs';
import { select, Store } from '@ngrx/store';
import { TranslocoDirective } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronRight } from '@ng-icons/lucide';
import { BrnDialogContent } from '@spartan-ng/brain/dialog';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmSwitch } from '@spartan-ng/helm/switch';
import { cookiesAccepted } from '../../../ngrx/actions/app-level-alerts.actions';
import { AppState } from '../../../ngrx/reducers';
import { selectShowCookieAlert } from '../../../ngrx/selectors/app-level-alerts.selectors';
import { readTrackingConsent } from '../../../services/core/tracking-consent.service';

@Component({
  selector: 'lc-cookie-dialog',
  templateUrl: './cookie-dialog.component.html',
  styleUrl: './cookie-dialog.component.scss',
  imports: [
    TranslocoDirective,
    AsyncPipe,
    FormsModule,
    HlmButton,
    HlmSwitch,
    NgIcon,
    BrnDialogContent,
    ...HlmDialogImports,
  ],
  providers: [provideIcons({ lucideChevronRight })],
})
export class CookieDialogComponent implements OnInit {
  public showCookieAlert$: Observable<boolean>;
  public errorTracking = false;
  public analytics = false;
  public cookieTab: 'consent' | 'details' | 'about' = 'consent';

  private store = inject<Store<AppState>>(Store);
  private destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    this.showCookieAlert$ = this.store.pipe(select(selectShowCookieAlert));
    this.showCookieAlert$
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.loadSavedChoices());
  }

  /**
   * Opens on the consent tab with the saved choices.
   * A first visit has no record yet, so both optional trackers start off.
   */
  private loadSavedChoices() {
    const consent = readTrackingConsent();
    this.errorTracking = consent?.errorTracking ?? false;
    this.analytics = consent?.analytics ?? false;
    this.cookieTab = 'consent';
  }

  public allowCookies() {
    this.store.dispatch(
      cookiesAccepted({
        errorTracking: this.errorTracking,
        analytics: this.analytics,
      }),
    );
  }

  public denyCookies() {
    this.errorTracking = false;
    this.analytics = false;
    this.allowCookies();
  }

  public allowAllCookies() {
    this.errorTracking = true;
    this.analytics = true;
    this.allowCookies();
  }

  public showCookieDetails() {
    this.cookieTab = 'details';
  }
}
