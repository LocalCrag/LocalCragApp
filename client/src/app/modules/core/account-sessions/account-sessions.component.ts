import { Component, inject, signal } from '@angular/core';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Store } from '@ngrx/store';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmSeparator } from '@spartan-ng/helm/separator';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { AppState } from '../../../ngrx/reducers';
import { AccountService } from '../../../services/crud/account.service';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';

/** Account section that logs the account out on every other browser and device. */
@Component({
  selector: 'lc-account-sessions',
  imports: [TranslocoDirective, HlmButton, HlmSeparator],
  templateUrl: './account-sessions.component.html',
  styleUrl: './account-sessions.component.scss',
})
export class AccountSessionsComponent {
  public readonly ending = signal(false);

  private accountService = inject(AccountService);
  private confirmDialog = inject(ConfirmDialogService);
  private transloco = inject(TranslocoService);
  private store = inject<Store<AppState>>(Store);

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

  private endOtherSessions(): void {
    this.ending.set(true);
    // A failed request is reported by the global HTTP error handling.
    this.accountService.endOtherSessions().subscribe({
      next: () => {
        this.ending.set(false);
        this.store.dispatch(toastNotification('OTHER_SESSIONS_ENDED'));
      },
      error: () => this.ending.set(false),
    });
  }
}
