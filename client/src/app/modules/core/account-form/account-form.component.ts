import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  inject,
  OnInit,
  ViewChild,
  signal,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import {
  TranslocoDirective,
  TranslocoPipe,
  TranslocoService,
} from '@jsverse/transloco';
import { FormDirective } from '../../shared/forms/form.directive';
import { LoadingState } from '../../../enums/loading-state';
import { UsersService } from '../../../services/crud/users.service';
import { Store } from '@ngrx/store';
import { AppState } from '../../../ngrx/reducers';
import { Title } from '@angular/platform-browser';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { User } from '../../../models/user';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { selectCurrentUser } from '../../../ngrx/selectors/auth.selectors';
import { take } from 'rxjs/operators';
import { AvatarUploadComponent } from '../../shared/forms/controls/avatar-upload/avatar-upload.component';
import {
  updateAccountSettings,
  logout,
} from '../../../ngrx/actions/auth.actions';
import { emailRegex } from '../../../utility/regex/email-regex';
import { emailsValidator } from '../../../utility/validators/emails.validator';

import { ControlGroupDirective } from '../../shared/forms/control-group.directive';
import { FormControlDirective } from '../../shared/forms/form-control.directive';
import { IfErrorDirective } from '../../shared/forms/if-error.directive';
import {
  DeleteOwnUserDialogComponent,
  DeleteOwnUserDialogResult,
} from '../delete-own-user-dialog/delete-own-user-dialog.component';
import { HasPermissionDirective } from '../../shared/directives/has-permission.directive';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AccountSettingsFormComponent } from '../account-settings-form/account-settings-form.component';
import { AccountPasswordComponent } from '../account-password/account-password.component';
import { AccountPasskeysComponent } from '../account-passkeys/account-passkeys.component';
import { AccountTwoFactorComponent } from '../account-two-factor/account-two-factor.component';
import { AccountSessionsComponent } from '../account-sessions/account-sessions.component';
import { UserRoleTagComponent } from '../../shared/components/user-role-tag/user-role-tag.component';
import { BrnDialogRef } from '@spartan-ng/brain/dialog';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideInfo } from '@ng-icons/lucide';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmAlert } from '@spartan-ng/helm/alert';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmSeparator } from '@spartan-ng/helm/separator';
import { PasswordInputComponent } from '../../shared/forms/controls/password-input/password-input.component';
import { PasskeyService } from '../../../services/crud/passkey.service';
import { SecondFactorCodeComponent } from '../second-factor-code/second-factor-code.component';
import { getPasskey, isPasskeyCancellation } from '../../../utility/webauthn';

import { personNameValidator } from '../../../utility/validators/person-name.validator';
@Component({
  selector: 'lc-account-form',
  imports: [
    NgIcon,
    HlmSeparator,
    HlmInput,
    HlmAlert,
    HlmButton,
    ReactiveFormsModule,
    TranslocoDirective,
    TranslocoPipe,
    AvatarUploadComponent,
    FormDirective,
    ControlGroupDirective,
    FormControlDirective,
    IfErrorDirective,
    HasPermissionDirective,
    AccountSettingsFormComponent,
    AccountPasswordComponent,
    AccountPasskeysComponent,
    AccountTwoFactorComponent,
    AccountSessionsComponent,
    UserRoleTagComponent,
    PasswordInputComponent,
    SecondFactorCodeComponent,
  ],
  templateUrl: './account-form.component.html',
  styleUrl: './account-form.component.scss',
  providers: [provideIcons({ lucideInfo })],
})
export class AccountFormComponent implements OnInit {
  @ViewChild(FormDirective) formDirective: FormDirective;

  public accountForm: FormGroup;
  public loadingStates = LoadingState;
  public loadingState = signal(LoadingState.DEFAULT);
  public emailChangedPreSave = false;
  public emailChangedPostSave = signal(false);
  public passwordRejected = signal(false);
  /** Sent with the current password when the account has a second factor. */
  public secondFactorCode = signal('');
  public savePressed = false;
  public currentUser = signal<User | undefined>(undefined);
  public deleteLoadingState: LoadingState = LoadingState.DEFAULT;
  public deleteError = false;
  public ref: BrnDialogRef<DeleteOwnUserDialogResult> | undefined;

  private destroyRef = inject(DestroyRef);
  private usersService = inject(UsersService);
  private store = inject<Store<AppState>>(Store);
  private title = inject(Title);
  private translocoService = inject(TranslocoService);
  private fb = inject(FormBuilder);
  private dialogService = inject(HlmDialogService);
  private passkeys = inject(PasskeyService);

  ngOnInit(): void {
    this.buildForm();
    this.store
      .select(selectInstanceName)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((instanceName) => {
        this.title.setTitle(
          `${this.translocoService.translate(marker('accountFormTabTitle'))} - ${instanceName}`,
        );
      });
  }

  public async save() {
    this.savePressed = true;
    this.passwordRejected.set(false);
    if (!this.accountForm.valid) {
      this.formDirective.markAsTouched();
      return;
    }
    const emailChanged = this.emailIsChanging();
    if (
      emailChanged &&
      this.currentUser()?.hasPassword &&
      !this.accountForm.get('currentPassword').value
    ) {
      this.formDirective.markAsTouched();
      return;
    }
    const user = new User();
    user.firstname = this.accountForm.get('firstname').value;
    user.lastname = this.accountForm.get('lastname').value;
    user.email = this.accountForm.get('emails.email').value;
    user.avatar = this.accountForm.get('avatar').value;
    const proof: {
      currentPassword?: string;
      passkey?: Record<string, unknown>;
      secondFactorCode?: string;
    } = {};
    if (emailChanged && this.currentUser()?.hasPassword) {
      proof.currentPassword = this.accountForm.get('currentPassword').value;
      proof.secondFactorCode = this.secondFactorCode().trim();
    }
    if (emailChanged && !this.currentUser()?.hasPassword) {
      try {
        const options = await firstValueFrom(this.passkeys.loginOptions());
        proof.passkey = await getPasskey(options);
      } catch (error) {
        if (!isPasskeyCancellation(error)) {
          this.store.dispatch(toastNotification('PASSKEY_ERROR'));
        }
        return;
      }
    }
    this.loadingState.set(LoadingState.LOADING);
    this.usersService.updateAccount(user, proof).subscribe({
      next: (updatedUser) => {
        this.store.dispatch(updateAccountSettings({ user: updatedUser }));
        this.store.dispatch(toastNotification('ACCOUNT_SETTINGS_UPDATED'));
        this.loadingState.set(LoadingState.DEFAULT);
        this.emailChangedPostSave.set(emailChanged);
        this.accountForm.get('currentPassword').setValue('');
        this.secondFactorCode.set('');
        if (emailChanged) {
          this.restoreCurrentEmailFields();
        }
      },
      error: (error: HttpErrorResponse) => {
        this.loadingState.set(LoadingState.DEFAULT);
        // A missing or wrong second-factor code gets its own notification.
        if (
          error.status === 401 &&
          this.currentUser()?.hasPassword &&
          !['TWO_FACTOR_CODE_REQUIRED', 'TWO_FACTOR_CODE_INVALID'].includes(
            error.error?.message,
          )
        ) {
          this.passwordRejected.set(true);
        }
      },
    });
  }

  /**
   * The pending address is not the account address yet. Put the inputs back
   * so the confirm field and the password field close again.
   */
  private restoreCurrentEmailFields() {
    const email = this.currentUser()?.email ?? '';
    const emails = this.accountForm.get('emails');
    emails.get('email').setValue(email, { emitEvent: false });
    emails.get('emailConfirm').setValue(email, { emitEvent: false });
    emails.get('email').markAsPristine();
    emails.get('emailConfirm').markAsPristine();
    emails.updateValueAndValidity();
    this.emailChangedPreSave = false;
  }

  public emailIsChanging(): boolean {
    const email = this.accountForm?.get('emails.email')?.value;
    return !!this.currentUser() && email !== this.currentUser().email;
  }

  private buildForm() {
    this.store
      .select(selectCurrentUser)
      .pipe(take(1))
      .subscribe((currentUser) => {
        this.currentUser.set(currentUser);
        this.accountForm = this.fb.group({
          avatar: [currentUser.avatar],
          firstname: [
            currentUser.firstname,
            [
              Validators.required,
              Validators.maxLength(120),
              personNameValidator(),
            ],
          ],
          lastname: [
            currentUser.lastname,
            [
              Validators.required,
              Validators.maxLength(120),
              personNameValidator(),
            ],
          ],
          currentPassword: [''],
          emails: this.fb.group(
            {
              email: [
                currentUser.email,
                [
                  Validators.required,
                  Validators.pattern(emailRegex),
                  Validators.maxLength(120),
                ],
              ],
              emailConfirm: [
                currentUser.email,
                [
                  Validators.required,
                  Validators.pattern(emailRegex),
                  Validators.maxLength(120),
                ],
              ],
            },
            {
              validators: emailsValidator(),
            },
          ),
        });
      });
    this.accountForm
      .get('emails.email')
      .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((email) => {
        const emailConfirm = this.accountForm.get('emails.emailConfirm');
        if (email === this.currentUser()?.email) {
          // Back at the account address the confirm field is hidden, so it
          // must not stay empty and keep the form invalid.
          emailConfirm.setValue(email);
          this.emailChangedPreSave = false;
          return;
        }
        if (!this.emailChangedPreSave) {
          emailConfirm.setValue('');
        }
        this.emailChangedPreSave = true;
      });
  }

  public emailsDontMatch(): boolean {
    if (
      this.accountForm.get('emails.email').pristine ||
      this.accountForm.get('emails.emailConfirm').pristine
    ) {
      return false;
    }
    return (
      this.accountForm.get('emails').errors &&
      this.accountForm.get('emails').errors['emailsMatch']
    );
  }

  public openDeleteDialog() {
    this.deleteError = false;
    this.ref = this.dialogService.open(DeleteOwnUserDialogComponent, {
      context: {
        email: this.currentUser()?.email,
        hasPassword: this.currentUser()?.hasPassword !== false,
      },
      showCloseButton: false,
      contentClass: 'max-w-[500px]',
    });
    this.ref.closed$
      .pipe(take(1))
      .subscribe((result: DeleteOwnUserDialogResult) => {
        if (result) {
          void this.deleteOwnUser(result.password, result.secondFactorCode);
        }
      });
  }

  /** The password, or a passkey assertion when the account has no password. */
  private async deleteOwnUser(
    password: string | null,
    secondFactorCode: string | null,
  ): Promise<void> {
    let stepUpCredential: Record<string, unknown> | null = null;
    if (password === null) {
      try {
        const options = await firstValueFrom(this.passkeys.loginOptions());
        stepUpCredential = await getPasskey(options);
      } catch (error) {
        if (!isPasskeyCancellation(error)) {
          this.store.dispatch(toastNotification('PASSKEY_ERROR'));
        }
        return;
      }
    }
    this.deleteLoadingState = LoadingState.LOADING;
    const proof = { password, stepUpCredential, secondFactorCode };
    this.usersService.deleteOwnUser(proof).subscribe({
      next: () => {
        this.deleteLoadingState = LoadingState.DEFAULT;
        // Auto logout after successful deletion
        this.store.dispatch(logout({ isAutoLogout: true, silent: false }));
      },
      error: () => {
        this.deleteLoadingState = LoadingState.DEFAULT;
        this.deleteError = true;
      },
    });
  }
}
