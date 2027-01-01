import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import { Store } from '@ngrx/store';
import { updateAccountSettings } from '../../../ngrx/actions/auth.actions';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { AppState } from '../../../ngrx/reducers';
import { selectCurrentUser } from '../../../ngrx/selectors/auth.selectors';
import { PasskeyService } from '../../../services/crud/passkey.service';
import { DatePipe } from '../../shared/pipes/date.pipe';
import { parseServerUtcDate } from '../../../utility/parse-server-utc-date';
import {
  PasskeyCredentialSummary,
  createPasskey,
  getPasskey,
  isPasskeyCancellation,
  isPasskeySupported,
} from '../../../utility/webauthn';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { PasswordInputComponent } from '../../shared/forms/controls/password-input/password-input.component';
import { HlmAlert } from '@spartan-ng/helm/alert';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmSeparator } from '@spartan-ng/helm/separator';
import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { openChangePasswordDialog } from '../change-password/change-password.component';
import { SecondFactorCodeComponent } from '../second-factor-code/second-factor-code.component';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import {
  lucideCheck,
  lucideCloud,
  lucideKey,
  lucideLock,
  lucidePencil,
  lucidePlus,
  lucideShield,
  lucideTrash2,
  lucideX,
} from '@ng-icons/lucide';

/** What the password field below the passkey list confirms. */
type PasswordProof =
  | { action: 'add' }
  | { action: 'removePassword' }
  | { action: 'delete'; passkey: PasskeyCredentialSummary };

@Component({
  selector: 'lc-account-passkeys',
  templateUrl: './account-passkeys.component.html',
  styleUrl: './account-passkeys.component.scss',
  imports: [
    NgIcon,
    HlmTooltip,
    HlmSeparator,
    HlmInput,
    HlmAlert,
    HlmButton,
    FormsModule,
    TranslocoDirective,
    DatePipe,
    PasswordInputComponent,
    SecondFactorCodeComponent,
    LoadErrorComponent,
  ],
  providers: [
    provideIcons({
      lucideCheck,
      lucideCloud,
      lucideKey,
      lucideLock,
      lucidePencil,
      lucidePlus,
      lucideShield,
      lucideTrash2,
      lucideX,
    }),
  ],
})
export class AccountPasskeysComponent implements OnInit {
  public passkeys = signal<PasskeyCredentialSummary[]>([]);
  public supported = isPasskeySupported();
  public loading = signal(false);
  /** True after the passkeys could not be loaded and there are none to show. */
  public loadFailed = signal(false);
  public adding = signal(false);
  public proving = signal<PasswordProof | null>(null);
  /** Banana-box target for the password that confirms the action in proving(). */
  public proofPassword = '';
  /** Sent with the password when the account has a second factor. */
  public proofCode = signal('');
  public deleting = signal(false);
  public removingPassword = signal(false);
  public hasPassword = signal(true);
  public editingId = signal<string | null>(null);
  public draftName = '';
  private passkeyService = inject(PasskeyService);
  private confirmDialog = inject(ConfirmDialogService);
  private dialogs = inject(HlmDialogService);
  private transloco = inject(TranslocoService);
  private store = inject<Store<AppState>>(Store);
  private destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    this.store
      .select(selectCurrentUser)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((user) => {
        this.hasPassword.set(user?.hasPassword !== false);
      });
    if (this.supported) {
      this.load();
    }
  }

  public lastUsed(passkey: PasskeyCredentialSummary): Date | null {
    return parseServerUtcDate(passkey.lastUsedAt);
  }

  public cannotDelete(): boolean {
    return !this.hasPassword() && this.passkeys().length <= 1;
  }

  public setPassword(): void {
    openChangePasswordDialog(this.dialogs);
  }

  public startRename(passkey: PasskeyCredentialSummary): void {
    this.editingId.set(passkey.id);
    this.draftName = passkey.name;
  }

  public async saveRename(passkey: PasskeyCredentialSummary): Promise<void> {
    const name = this.draftName.trim();
    if (!name) {
      return;
    }
    try {
      const updated = await firstValueFrom(
        this.passkeyService.rename(passkey.id, name),
      );
      this.passkeys.set(
        this.passkeys().map((item) =>
          item.id === updated.id ? updated : item,
        ),
      );
      this.editingId.set(null);
      this.store.dispatch(toastNotification('PASSKEY_RENAMED'));
    } catch {
      this.store.dispatch(toastNotification('PASSKEY_ERROR'));
    }
  }

  public cancelProof(): void {
    this.proving.set(null);
    this.proofPassword = '';
    this.proofCode.set('');
  }

  /** Runs the action the password field confirms. */
  public submitProof(): void {
    const proof = this.proving();
    if (!proof || !this.proofPassword.trim()) {
      return;
    }
    if (proof.action === 'add') {
      this.add();
    } else if (proof.action === 'removePassword') {
      this.removePassword();
    } else {
      this.delete(proof.passkey);
    }
  }

  public proofBusy(): boolean {
    return this.adding() || this.removingPassword() || this.deleting();
  }

  public async add(): Promise<void> {
    if (this.hasPassword() && !this.proofPassword.trim()) {
      this.askForPassword({ action: 'add' });
      return;
    }
    this.adding.set(true);
    try {
      const password = this.hasPassword() ? this.proofPassword : null;
      let stepUpCredential: Record<string, unknown> | null = null;
      if (!this.hasPassword()) {
        const loginOptions = await firstValueFrom(
          this.passkeyService.loginOptions(),
        );
        stepUpCredential = await getPasskey(loginOptions);
      }
      const options = await firstValueFrom(
        this.passkeyService.registerOptions(
          password,
          this.hasPassword() ? this.proofCode() : null,
        ),
      );
      const credential = await createPasskey(options);
      const name = this.transloco.translate(
        marker('accountPasskeys.defaultName'),
      );
      await firstValueFrom(
        this.passkeyService.registerVerify(credential, name, {
          password,
          stepUpCredential,
        }),
      );
      this.cancelProof();
      this.store.dispatch(toastNotification('PASSKEY_ADDED'));
      this.load();
    } catch (error) {
      if (!isPasskeyCancellation(error) && !this.alreadyNotified(error)) {
        this.store.dispatch(toastNotification('PASSKEY_ERROR'));
      }
    } finally {
      this.adding.set(false);
    }
  }

  public confirmDelete(passkey: PasskeyCredentialSummary): void {
    this.openConfirm(
      marker('accountPasskeys.confirmDeleteTitle'),
      marker('accountPasskeys.confirmDelete'),
      marker('accountPasskeys.yesDelete'),
      marker('accountPasskeys.noDontDelete'),
      () => {
        if (this.hasPassword()) {
          this.askForPassword({ action: 'delete', passkey });
        } else {
          this.delete(passkey);
        }
      },
    );
  }

  private askForPassword(proof: PasswordProof): void {
    this.proofPassword = '';
    this.proofCode.set('');
    this.proving.set(proof);
  }

  private openConfirm(
    titleKey: string,
    messageKey: string,
    acceptKey: string,
    rejectKey: string,
    accept: () => void,
  ): void {
    this.confirmDialog.open({
      title: this.transloco.translate(titleKey),
      message: this.transloco.translate(messageKey),
      acceptLabel: this.transloco.translate(acceptKey),
      rejectLabel: this.transloco.translate(rejectKey),
      destructive: true,
      accept,
    });
  }

  /** Loads the passkeys. Also called to try again after a failed load. */
  public load(): void {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.passkeyService.list().subscribe({
      next: (passkeys) => {
        this.passkeys.set(passkeys);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        if (this.passkeys().length === 0) {
          this.loadFailed.set(true);
        } else {
          // A failed reload keeps the passkeys that are already shown.
          this.store.dispatch(toastNotification('PASSKEY_ERROR'));
        }
      },
    });
  }

  public confirmRemovePassword(): void {
    this.openConfirm(
      marker('accountPasskeys.confirmRemovePasswordTitle'),
      marker('accountPasskeys.confirmRemovePassword'),
      marker('accountPasskeys.yesRemovePassword'),
      marker('accountPasskeys.keepPassword'),
      () => this.askForPassword({ action: 'removePassword' }),
    );
  }

  /**
   * The server wants the password, or a passkey assertion when the account has
   * none. The passkey being removed may give that assertion.
   */
  private async delete(passkey: PasskeyCredentialSummary): Promise<void> {
    this.deleting.set(true);
    try {
      const proof = this.hasPassword()
        ? { password: this.proofPassword, secondFactorCode: this.proofCode() }
        : { stepUpCredential: await this.existingPasskey() };
      await firstValueFrom(this.passkeyService.delete(passkey.id, proof));
      this.cancelProof();
      this.passkeys.set(
        this.passkeys().filter((item) => item.id !== passkey.id),
      );
      this.store.dispatch(toastNotification('PASSKEY_REMOVED'));
    } catch (error) {
      if (!isPasskeyCancellation(error) && !this.alreadyNotified(error)) {
        this.store.dispatch(toastNotification('PASSKEY_ERROR'));
      }
    } finally {
      this.deleting.set(false);
    }
  }

  private removePassword(): void {
    this.removingPassword.set(true);
    const removal = this.passkeyService.removePassword(
      this.proofPassword,
      this.proofCode(),
    );
    removal.subscribe({
      next: (user) => {
        this.removingPassword.set(false);
        this.cancelProof();
        this.store.dispatch(updateAccountSettings({ user }));
        this.store.dispatch(toastNotification('PASSWORD_REMOVED'));
      },
      error: (error) => {
        this.removingPassword.set(false);
        if (!this.alreadyNotified(error)) {
          this.store.dispatch(toastNotification('PASSKEY_ERROR'));
        }
      },
    });
  }

  private async existingPasskey(): Promise<Record<string, unknown>> {
    const options = await firstValueFrom(this.passkeyService.loginOptions());
    return getPasskey(options);
  }

  /** Errors the server names get their own notification elsewhere. */
  private alreadyNotified(error: unknown): boolean {
    const message =
      error instanceof HttpErrorResponse ? error.error?.message : null;
    return [
      'CANNOT_REMOVE_LAST_PASSKEY',
      'CANNOT_REMOVE_PASSWORD',
      'OLD_PASSWORD_INCORRECT',
      'TWO_FACTOR_CODE_REQUIRED',
      'TWO_FACTOR_CODE_INVALID',
    ].includes(message);
  }
}
