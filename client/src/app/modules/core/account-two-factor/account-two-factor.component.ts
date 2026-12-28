import {
  Component,
  DestroyRef,
  OnInit,
  inject,
  ChangeDetectorRef,
  signal,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DomSanitizer, SafeUrl } from '@angular/platform-browser';
import { Store } from '@ngrx/store';
import { TranslocoDirective } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideMail, lucideSmartphone } from '@ng-icons/lucide';
import { HlmAlert } from '@spartan-ng/helm/alert';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmSeparator } from '@spartan-ng/helm/separator';
import { firstValueFrom } from 'rxjs';
import { updateAccountSettings } from '../../../ngrx/actions/auth.actions';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { AppState } from '../../../ngrx/reducers';
import { selectCurrentUser } from '../../../ngrx/selectors/auth.selectors';
import { User } from '../../../models/user';
import { PasskeyService } from '../../../services/crud/passkey.service';
import {
  StepUpProof,
  TwoFactorService,
} from '../../../services/crud/two-factor.service';
import { getPasskey, isPasskeyCancellation } from '../../../utility/webauthn';
import { PasswordInputComponent } from '../../shared/forms/controls/password-input/password-input.component';
import { SecondFactorCodeComponent } from '../second-factor-code/second-factor-code.component';

type Method = 'totp' | 'email';

@Component({
  selector: 'lc-account-two-factor',
  templateUrl: './account-two-factor.component.html',
  styleUrl: './account-two-factor.component.scss',
  providers: [provideIcons({ lucideMail, lucideSmartphone })],
  imports: [
    TranslocoDirective,
    FormsModule,
    NgIcon,
    HlmAlert,
    HlmButton,
    HlmInput,
    HlmSeparator,
    PasswordInputComponent,
    SecondFactorCodeComponent,
  ],
})
export class AccountTwoFactorComponent implements OnInit {
  public hasPassword = signal(true);
  public totpEnabled = signal(false);
  public emailEnabled = signal(false);
  public totpSecret = signal<string | null>(null);
  public totpQr = signal<SafeUrl | null>(null);
  public totpCode = signal('');
  public emailCode = signal('');
  public emailSetup = signal(false);
  public disabling = signal<Method | null>(null);
  public proving = signal<Method | null>(null);
  /** Banana-box target for the disable-password field. */
  public disablePassword = '';
  /** Code from the current authenticator, required to turn it off. */
  public disableCode = signal('');
  /** Banana-box target for the enable-password field. Kept until the new secret is confirmed. */
  public setupPassword = '';
  /**
   * Code that goes with the password when the account already has a second factor:
   * to start and to confirm authenticator setup, and to turn email codes off.
   * Each request uses up a code, so the field is emptied after every accepted one.
   */
  public secondFactorCode = signal('');
  public busy = signal(false);

  private twoFactor = inject(TwoFactorService);
  private passkeys = inject(PasskeyService);
  private cdr = inject(ChangeDetectorRef);
  private store = inject<Store<AppState>>(Store);
  private destroyRef = inject(DestroyRef);
  private sanitizer = inject(DomSanitizer);

  ngOnInit(): void {
    this.store
      .select(selectCurrentUser)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((user) => this.applyUser(user));
  }

  public get passwordWithoutTwoFactor(): boolean {
    return this.hasPassword() && !this.totpEnabled() && !this.emailEnabled();
  }

  public async startTotp(): Promise<void> {
    if (this.hasPassword() && !this.setupPassword.trim()) {
      this.proving.set('totp');
      return;
    }
    this.busy.set(true);
    try {
      const setup = await firstValueFrom(
        this.twoFactor.startTotp({
          password: this.hasPassword() ? this.setupPassword : null,
          stepUpCredential: this.hasPassword()
            ? null
            : await this.existingPasskey(),
          secondFactorCode: this.hasPassword() ? this.secondFactorCode() : null,
        }),
      );
      this.secondFactorCode.set('');
      this.totpSecret.set(setup.secret);
      this.totpQr.set(this.sanitizer.bypassSecurityTrustUrl(setup.qrCode));
      this.totpCode.set('');
      this.proving.set(null);
    } catch (error) {
      if (isPasskeyCancellation(error)) {
        return;
      }
    } finally {
      this.busy.set(false);
    }
  }

  public async confirmTotp(): Promise<void> {
    if (this.totpCode().trim().length !== 6) {
      return;
    }
    this.busy.set(true);
    try {
      const user = await firstValueFrom(
        this.twoFactor.confirmTotp(this.totpCode().trim(), {
          password: this.hasPassword() ? this.setupPassword : null,
          stepUpCredential: this.hasPassword()
            ? null
            : await this.existingPasskey(),
          secondFactorCode: this.hasPassword() ? this.secondFactorCode() : null,
        }),
      );
      this.setupPassword = '';
      this.secondFactorCode.set('');
      this.finish(user, 'TWO_FACTOR_ENABLED');
      this.totpSecret.set(null);
      this.totpQr.set(null);
    } catch (error) {
      this.busy.set(false);
      if (isPasskeyCancellation(error)) {
        return;
      }
    }
  }

  public async startEmail(): Promise<void> {
    this.busy.set(true);
    try {
      await firstValueFrom(this.twoFactor.startEmail());
      this.emailSetup.set(true);
      this.emailCode.set('');
      this.store.dispatch(toastNotification('TWO_FACTOR_EMAIL_SENT'));
    } finally {
      this.busy.set(false);
    }
  }

  public async confirmEmail(): Promise<void> {
    if (this.emailCode().trim().length !== 6) {
      return;
    }
    this.busy.set(true);
    try {
      const user = await firstValueFrom(
        this.twoFactor.confirmEmail(this.emailCode().trim()),
      );
      this.finish(user, 'TWO_FACTOR_ENABLED');
      this.emailSetup.set(false);
    } catch (error) {
      this.busy.set(false);
      if (
        error instanceof HttpErrorResponse &&
        error.error?.message === 'TWO_FACTOR_SETUP_CODE_INVALIDATED'
      ) {
        // The server discarded the code. Show the button that sends a new one.
        this.emailSetup.set(false);
        this.emailCode.set('');
      }
    }
  }

  public async disable(method: Method): Promise<void> {
    const missingCode =
      method === 'totp' && this.disableCode().trim().length !== 6;
    if ((this.hasPassword() && !this.disablePassword) || missingCode) {
      this.disabling.set(method);
      return;
    }
    this.busy.set(true);
    try {
      const proof: StepUpProof = this.hasPassword()
        ? { password: this.disablePassword }
        : { stepUpCredential: await this.existingPasskey() };
      if (method === 'email' && this.hasPassword()) {
        proof.secondFactorCode = this.secondFactorCode();
      }
      const user = await firstValueFrom(
        method === 'totp'
          ? this.twoFactor.disableTotp({
              ...proof,
              currentCode: this.disableCode().trim(),
            })
          : this.twoFactor.disableEmail(proof),
      );
      this.finish(user, 'TWO_FACTOR_DISABLED');
      this.disabling.set(null);
      this.disablePassword = '';
      this.disableCode.set('');
      this.secondFactorCode.set('');
      this.cdr.markForCheck();
    } catch {
      this.busy.set(false);
    }
  }

  public cancelSetup(): void {
    this.totpSecret.set(null);
    this.totpQr.set(null);
    this.totpCode.set('');
    this.emailSetup.set(false);
    this.emailCode.set('');
    this.disabling.set(null);
    this.proving.set(null);
    this.disablePassword = '';
    this.disableCode.set('');
    this.setupPassword = '';
    this.secondFactorCode.set('');
    this.cdr.markForCheck();
  }

  private async existingPasskey(): Promise<Record<string, unknown>> {
    const options = await firstValueFrom(this.passkeys.loginOptions());
    return getPasskey(options);
  }

  private applyUser(user: User | null): void {
    this.hasPassword.set(user?.hasPassword !== false);
    this.totpEnabled.set(user?.totpEnabled === true);
    this.emailEnabled.set(user?.emailTwoFactorEnabled === true);
  }

  private finish(
    user: User,
    notification: 'TWO_FACTOR_ENABLED' | 'TWO_FACTOR_DISABLED',
  ): void {
    this.busy.set(false);
    this.applyUser(user);
    this.store.dispatch(updateAccountSettings({ user }));
    this.store.dispatch(toastNotification(notification));
  }
}
