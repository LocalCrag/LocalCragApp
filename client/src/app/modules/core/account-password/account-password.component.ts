import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslocoDirective } from '@jsverse/transloco';
import { Store } from '@ngrx/store';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { HlmSeparator } from '@spartan-ng/helm/separator';
import { User } from '../../../models/user';
import { AppState } from '../../../ngrx/reducers';
import { selectCurrentUser } from '../../../ngrx/selectors/auth.selectors';
import { DatePipe } from '../../shared/pipes/date.pipe';
import { TimeAgoPipe } from '../../shared/pipes/time-ago.pipe';
import { openChangePasswordDialog } from '../change-password/change-password.component';

@Component({
  selector: 'lc-account-password',
  imports: [TranslocoDirective, HlmButton, HlmSeparator, DatePipe, TimeAgoPipe],
  templateUrl: './account-password.component.html',
  styleUrl: './account-password.component.scss',
})
export class AccountPasswordComponent {
  public readonly currentUser = signal<User | undefined>(undefined);
  public readonly hasPassword = computed(
    () => this.currentUser()?.hasPassword !== false,
  );
  /** Recorded password change, or the activation time when that was never stored. */
  public readonly passwordChangedAt = computed(
    () =>
      this.currentUser()?.passwordChangedAt ??
      this.currentUser()?.activatedAt ??
      null,
  );

  private dialogs = inject(HlmDialogService);
  private store = inject<Store<AppState>>(Store);
  private destroyRef = inject(DestroyRef);

  constructor() {
    this.store
      .select(selectCurrentUser)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((user) => this.currentUser.set(user));
  }

  public openChangePassword(): void {
    openChangePasswordDialog(this.dialogs);
  }
}
