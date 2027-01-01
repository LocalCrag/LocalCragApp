import { Component, inject, OnInit, signal } from '@angular/core';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideLogOut,
  lucideMonitor,
  lucideSmartphone,
} from '@ng-icons/lucide';
import { Store } from '@ngrx/store';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmSeparator } from '@spartan-ng/helm/separator';
import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import { AccountSession, APP_BROWSER } from '../../../models/account-session';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { AppState } from '../../../ngrx/reducers';
import { AccountService } from '../../../services/crud/account.service';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { DatePipe } from '../../shared/pipes/date.pipe';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

const MOBILE_SYSTEMS = ['Android', 'iOS', 'iPadOS'];

/** Account section that lists the logged-in browsers and devices and logs them out. */
@Component({
  selector: 'lc-account-sessions',
  imports: [
    TranslocoDirective,
    HlmButton,
    HlmSeparator,
    HlmTooltip,
    NgIcon,
    DatePipe,
    LoadErrorComponent,
  ],
  providers: [provideIcons({ lucideLogOut, lucideMonitor, lucideSmartphone })],
  templateUrl: './account-sessions.component.html',
  styleUrl: './account-sessions.component.scss',
})
export class AccountSessionsComponent implements OnInit {
  public readonly sessions = signal<AccountSession[]>([]);
  public readonly loading = signal(false);
  /** True after the sessions could not be loaded and there are none to show. */
  public readonly loadFailed = signal(false);
  public readonly ending = signal(false);

  private accountService = inject(AccountService);
  private confirmDialog = inject(ConfirmDialogService);
  private transloco = inject(TranslocoService);
  private store = inject<Store<AppState>>(Store);

  ngOnInit(): void {
    this.loadSessions();
  }

  public hasOtherSessions(): boolean {
    return this.sessions().some((session) => !session.current);
  }

  public deviceName(session: AccountSession): string {
    const browser =
      session.browser === APP_BROWSER
        ? this.transloco.translate(marker('accountSessions.app'))
        : session.browser;
    const system = session.operatingSystem;
    if (browser && system) {
      return this.transloco.translate(marker('accountSessions.deviceName'), {
        browser,
        system,
      });
    }
    return (
      browser ||
      system ||
      this.transloco.translate(marker('accountSessions.unknownDevice'))
    );
  }

  public deviceIcon(session: AccountSession): string {
    return MOBILE_SYSTEMS.includes(session.operatingSystem ?? '')
      ? 'lucideSmartphone'
      : 'lucideMonitor';
  }

  public confirmEndOtherSessions(): void {
    this.confirmDialog.open({
      title: this.transloco.translate(marker('accountSessions.confirmTitle')),
      message: this.transloco.translate(
        marker('accountSessions.confirmMessage'),
      ),
      acceptLabel: this.transloco.translate(
        marker('accountSessions.confirmAccept'),
      ),
      accept: () => this.endOtherSessions(),
    });
  }

  public confirmEndSession(session: AccountSession): void {
    this.confirmDialog.open({
      title: this.transloco.translate(
        marker('accountSessions.confirmEndOneTitle'),
      ),
      message: this.transloco.translate(
        marker('accountSessions.confirmEndOneMessage'),
        { device: this.deviceName(session) },
      ),
      acceptLabel: this.transloco.translate(
        marker('accountSessions.confirmEndOneAccept'),
      ),
      accept: () => this.endSession(session),
    });
  }

  /** Loads the sessions. Also called to try again after a failed load. */
  public loadSessions(): void {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.accountService.getSessions().subscribe({
      next: (sessions) => {
        this.sessions.set(sessions);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        // A failed reload keeps the sessions that are already shown.
        this.loadFailed.set(this.sessions().length === 0);
      },
    });
  }

  private endOtherSessions(): void {
    this.ending.set(true);
    // A failed request is reported by the global HTTP error handling.
    this.accountService.endOtherSessions().subscribe({
      next: () => {
        this.ending.set(false);
        this.sessions.update((sessions) => sessions.filter((s) => s.current));
        this.store.dispatch(toastNotification('OTHER_SESSIONS_ENDED'));
      },
      error: () => this.ending.set(false),
    });
  }

  private endSession(session: AccountSession): void {
    this.ending.set(true);
    this.accountService.endSession(session.id).subscribe({
      next: () => {
        this.ending.set(false);
        this.sessions.update((sessions) =>
          sessions.filter((s) => s.id !== session.id),
        );
        this.store.dispatch(toastNotification('SESSION_ENDED'));
      },
      error: () => {
        this.ending.set(false);
        // The session may have ended on its own meanwhile.
        this.loadSessions();
      },
    });
  }
}
