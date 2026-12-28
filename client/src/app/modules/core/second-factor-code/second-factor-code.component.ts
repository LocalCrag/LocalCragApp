import {
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  model,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslocoDirective } from '@jsverse/transloco';
import { Store } from '@ngrx/store';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmInput } from '@spartan-ng/helm/input';
import { User } from '../../../models/user';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { AppState } from '../../../ngrx/reducers';
import { selectCurrentUser } from '../../../ngrx/selectors/auth.selectors';
import { TwoFactorService } from '../../../services/crud/two-factor.service';

/**
 * Whether the server wants a second-factor code next to the password for a
 * sensitive account change. An account with no password proves a passkey instead.
 */
export function secondFactorCodeRequired(
  user: User | null | undefined,
): boolean {
  return (
    !!user &&
    user.hasPassword !== false &&
    (user.totpEnabled === true || user.emailTwoFactorEnabled === true)
  );
}

/**
 * Code field for the forms that confirm a sensitive account change with the password.
 * Renders nothing for an account without a second factor. With email codes it also
 * offers to send a code.
 */
@Component({
  selector: 'lc-second-factor-code',
  templateUrl: './second-factor-code.component.html',
  styleUrl: './second-factor-code.component.scss',
  imports: [TranslocoDirective, HlmButton, HlmInput],
  host: {
    '[class.second-factor-code-hidden]': '!required()',
  },
})
export class SecondFactorCodeComponent implements OnInit {
  /** The code as typed. Send it trimmed, or null when it is empty. */
  public code = model('');
  /** Prefix of the data-cy attributes. */
  public cy = input('second-factor-code');

  public totpEnabled = signal(false);
  public emailEnabled = signal(false);
  public required = signal(false);
  public sending = signal(false);
  public hint = computed(() => {
    if (this.totpEnabled() && this.emailEnabled()) {
      return 'both';
    }
    return this.totpEnabled() ? 'totp' : 'email';
  });

  private twoFactor = inject(TwoFactorService);
  private store = inject<Store<AppState>>(Store);
  private destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    this.store
      .select(selectCurrentUser)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((user) => {
        this.required.set(secondFactorCodeRequired(user));
        this.totpEnabled.set(user?.totpEnabled === true);
        this.emailEnabled.set(user?.emailTwoFactorEnabled === true);
      });
  }

  public sendCode(): void {
    this.sending.set(true);
    this.twoFactor.sendStepUpCode().subscribe({
      next: () => {
        this.sending.set(false);
        this.code.set('');
        this.store.dispatch(toastNotification('TWO_FACTOR_EMAIL_SENT'));
      },
      error: () => this.sending.set(false),
    });
  }
}
