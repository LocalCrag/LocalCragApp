import {
  Component,
  HostBinding,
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
import { take } from 'rxjs';
import { AppState } from '../../../ngrx/reducers';
import { User } from '../../../models/user';
import { AuthCrudService } from '../../../services/crud/auth-crud.service';
import { updateAccountSettings } from '../../../ngrx/actions/auth.actions';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { selectCurrentUser } from '../../../ngrx/selectors/auth.selectors';
import { FormDirective } from '../../shared/forms/form.directive';
import { PasswordGroupComponent } from '../../shared/forms/controls/password-group/password-group.component';
import { Router } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import {
  TranslocoDirective,
  TranslocoPipe,
  TranslocoService,
} from '@jsverse/transloco';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { HlmButton } from '@spartan-ng/helm/button';
import { ControlGroupDirective } from '../../shared/forms/control-group.directive';
import { PasswordInputComponent } from '../../shared/forms/controls/password-input/password-input.component';
import { FormControlDirective } from '../../shared/forms/form-control.directive';
import { IfErrorDirective } from '../../shared/forms/if-error.directive';

/**
 * A component that shows a form for changing the user's password.
 */
@Component({
  selector: 'lc-change-password',
  templateUrl: './change-password.component.html',
  styleUrls: ['./change-password.component.scss'],
  encapsulation: ViewEncapsulation.None,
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
  ],
})
export class ChangePasswordComponent implements OnInit {
  @HostBinding('class.auth-view') authView: boolean = true;

  @ViewChild(FormDirective) formDirective: FormDirective;

  public changePasswordForm: FormGroup;
  public readonly loading = signal(false);
  public changePasswordPressed = false;
  public readonly hasPassword = signal(true);
  public readonly strengthUserInputs = signal<string[]>([]);

  private authCrudService = inject(AuthCrudService);
  private title = inject(Title);
  private translocoService = inject(TranslocoService);
  private store = inject<Store<AppState>>(Store);
  private router = inject(Router);
  private fb = inject(FormBuilder);

  /**
   * Builds the form on component initialization.
   */
  ngOnInit() {
    this.store.select(selectInstanceName).subscribe((instanceName) => {
      this.title.setTitle(
        `${this.translocoService.translate(marker('changePasswordBrowserTitle'))} - ${instanceName}`,
      );
    });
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
        if (!this.hasPassword) {
          const oldPassword = this.changePasswordForm.get('oldPassword');
          oldPassword.clearValidators();
          oldPassword.updateValueAndValidity();
        }
      });
  }

  /**
   * Changes the password.
   */
  public changePassword() {
    this.changePasswordPressed = true;
    if (this.changePasswordForm.valid) {
      this.loading.set(true);
      this.authCrudService
        .changePassword(
          this.hasPassword()
            ? this.changePasswordForm.get('oldPassword').value
            : null,
          this.changePasswordForm.get('newPasswords').value.password,
        )
        .subscribe({
          next: () => {
            this.loading.set(false);
            if (!this.hasPassword()) {
              this.store
                .select(selectCurrentUser)
                .pipe(take(1))
                .subscribe((user) => {
                  if (!user) {
                    return;
                  }
                  const updated = Object.assign(new User(), user);
                  updated.hasPassword = true;
                  this.store.dispatch(updateAccountSettings({ user: updated }));
                });
            }
            this.store.dispatch(toastNotification('CHANGE_PASSWORD_SUCCESS'));
            this.router.navigate(['']);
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
