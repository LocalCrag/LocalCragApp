import {
  Component,
  OnInit,
  signal,
  ViewChild,
  ViewEncapsulation,
  inject,
} from '@angular/core';
import {
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Store } from '@ngrx/store';
import { firstValueFrom, take } from 'rxjs';
import { AppState } from '../../../ngrx/reducers';
import { User } from '../../../models/user';
import { AuthCrudService } from '../../../services/crud/auth-crud.service';
import { PasskeyService } from '../../../services/crud/passkey.service';
import { getPasskey, isPasskeyCancellation } from '../../../utility/webauthn';
import { updateAccountSettings } from '../../../ngrx/actions/auth.actions';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { selectCurrentUser } from '../../../ngrx/selectors/auth.selectors';
import { FormDirective } from '../../shared/forms/form.directive';
import { PasswordGroupComponent } from '../../shared/forms/controls/password-group/password-group.component';
import { TranslocoDirective, TranslocoPipe } from '@jsverse/transloco';
import { BrnDialogRef } from '@spartan-ng/brain/dialog';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { ControlGroupDirective } from '../../shared/forms/control-group.directive';
import { PasswordInputComponent } from '../../shared/forms/controls/password-input/password-input.component';
import { FormControlDirective } from '../../shared/forms/form-control.directive';
import { IfErrorDirective } from '../../shared/forms/if-error.directive';
import { SecondFactorCodeComponent } from '../second-factor-code/second-factor-code.component';

/** Opens the password form over the account page. */
export function openChangePasswordDialog(
  dialogs: HlmDialogService,
): BrnDialogRef {
  return dialogs.open(ChangePasswordComponent, {
    contentClass: 'sm:max-w-lg max-h-[calc(100dvh-2rem)] overflow-y-auto',
  });
}

/**
 * A component that shows a form for changing the user's password.
 */
@Component({
  selector: 'lc-change-password',
  templateUrl: './change-password.component.html',
  styleUrls: ['./change-password.component.scss'],
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'change-password-dialog',
  },
  imports: [
    ReactiveFormsModule,
    HlmButton,
    TranslocoDirective,
    TranslocoPipe,
    FormDirective,
    ControlGroupDirective,
    FormControlDirective,
    IfErrorDirective,
    PasswordInputComponent,
    PasswordGroupComponent,
    SecondFactorCodeComponent,
  ],
})
export class ChangePasswordComponent implements OnInit {
  @ViewChild(FormDirective) formDirective: FormDirective;

  private readonly dialogRef = inject(BrnDialogRef);

  public changePasswordForm: FormGroup;
  public readonly loading = signal(false);
  public changePasswordPressed = false;
  public readonly hasPassword = signal(true);
  public readonly strengthUserInputs = signal<string[]>([]);
  /** Sent with the old password when the account has a second factor. */
  public readonly secondFactorCode = signal('');

  private authCrudService = inject(AuthCrudService);
  private passkeys = inject(PasskeyService);
  private store = inject<Store<AppState>>(Store);
  private fb = inject(FormBuilder);

  /**
   * Builds the form on component initialization.
   */
  ngOnInit() {
    this.buildForm();
    this.store
      .select(selectCurrentUser)
      .pipe(take(1))
      .subscribe((user) => {
        this.hasPassword.set(user?.hasPassword !== false);
        this.strengthUserInputs.set(
          [user?.firstname, user?.lastname, user?.email].filter(
            (value): value is string => !!value,
          ),
        );
        if (!this.hasPassword()) {
          const oldPassword = this.changePasswordForm.get('oldPassword');
          oldPassword.clearValidators();
          oldPassword.updateValueAndValidity();
        }
      });
  }

  /**
   * Changes the password. An account without one confirms with a passkey first.
   */
  public async changePassword() {
    this.changePasswordPressed = true;
    if (this.changePasswordForm.valid) {
      this.loading.set(true);
      let stepUpCredential: Record<string, unknown> | null = null;
      if (!this.hasPassword()) {
        try {
          const options = await firstValueFrom(this.passkeys.loginOptions());
          stepUpCredential = await getPasskey(options);
        } catch (error) {
          this.loading.set(false);
          if (!isPasskeyCancellation(error)) {
            this.store.dispatch(toastNotification('PASSKEY_ERROR'));
          }
          return;
        }
      }
      this.authCrudService
        .changePassword(
          this.hasPassword()
            ? this.changePasswordForm.get('oldPassword').value
            : null,
          this.changePasswordForm.get('newPasswords').value.password,
          stepUpCredential,
          this.hasPassword() ? this.secondFactorCode() : null,
        )
        .subscribe({
          next: () => {
            this.loading.set(false);
            this.store
              .select(selectCurrentUser)
              .pipe(take(1))
              .subscribe((user) => {
                if (!user) {
                  return;
                }
                const updated = Object.assign(new User(), user);
                updated.hasPassword = true;
                updated.passwordChangedAt = new Date();
                this.store.dispatch(updateAccountSettings({ user: updated }));
              });
            this.store.dispatch(toastNotification('CHANGE_PASSWORD_SUCCESS'));
            this.dialogRef.close();
          },
          error: () => {
            this.loading.set(false);
          },
        });
    } else {
      this.formDirective.markAsTouched();
    }
  }

  /**
   * Builds the password change form.
   */
  private buildForm() {
    this.changePasswordForm = this.fb.group({
      newPasswords: [null],
      oldPassword: [
        '',
        [
          Validators.required,
          Validators.minLength(8),
          Validators.maxLength(120),
        ],
      ],
    });
  }
}
