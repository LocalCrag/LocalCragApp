import {
  Component,
  DestroyRef,
  HostBinding,
  OnInit,
  signal,
  ViewChild,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { HlmAlert } from '@spartan-ng/helm/alert';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmSeparator } from '@spartan-ng/helm/separator';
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
import { Router, RouterLink } from '@angular/router';
import { FormDirective } from '../../shared/forms/form.directive';
import { LoadingState } from '../../../enums/loading-state';
import { Store } from '@ngrx/store';
import { firstValueFrom, merge } from 'rxjs';
import { AppState } from '../../../ngrx/reducers';
import { User } from '../../../models/user';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { PasskeyService } from '../../../services/crud/passkey.service';
import { UsersService } from '../../../services/crud/users.service';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { Title } from '@angular/platform-browser';
import { emailRegex } from '../../../utility/regex/email-regex';
import { emailsValidator } from '../../../utility/validators/emails.validator';
import { ControlGroupDirective } from '../../shared/forms/control-group.directive';
import { PasswordGroupComponent } from '../../shared/forms/controls/password-group/password-group.component';
import { FormControlDirective } from '../../shared/forms/form-control.directive';
import { IfErrorDirective } from '../../shared/forms/if-error.directive';
import {
  createPasskey,
  isPasskeyCancellation,
  isPasskeySupported,
} from '../../../utility/webauthn';

import { personNameValidator } from '../../../utility/validators/person-name.validator';
@Component({
  selector: 'lc-register',
  imports: [
    HlmAlert,
    HlmButton,
    HlmInput,
    HlmSeparator,
    ReactiveFormsModule,
    TranslocoDirective,
    TranslocoPipe,
    RouterLink,
    FormDirective,
    ControlGroupDirective,
    FormControlDirective,
    IfErrorDirective,
    PasswordGroupComponent,
  ],
  templateUrl: './register.component.html',
  styleUrl: './register.component.scss',
})
export class RegisterComponent implements OnInit {
  @HostBinding('class.auth-view') authView: boolean = true;

  @ViewChild(FormDirective) formDirective: FormDirective;

  public registrationForm: FormGroup;
  public loadingStates = LoadingState;
  public readonly loadingState = signal<LoadingState>(LoadingState.DEFAULT);
  public readonly passwordUserInputs = signal<string[]>([]);
  public registerPressed = false;
  public passkeySupported = isPasskeySupported();
  public readonly passkeyLoading = signal(false);

  private router = inject(Router);
  private usersService = inject(UsersService);
  private passkeys = inject(PasskeyService);
  private store = inject<Store<AppState>>(Store);
  private title = inject(Title);
  private translocoService = inject(TranslocoService);
  private fb = inject(FormBuilder);
  private destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    this.buildForm();
    merge(
      this.registrationForm.get('firstname').valueChanges,
      this.registrationForm.get('lastname').valueChanges,
      this.registrationForm.get('emails.email').valueChanges,
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() =>
        this.passwordUserInputs.set(this.currentPasswordUserInputs()),
      );
    this.store
      .select(selectInstanceName)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((instanceName) => {
        this.title.setTitle(
          `${this.translocoService.translate(marker('registerFormTabTitle'))} - ${instanceName}`,
        );
      });
  }

  public register() {
    this.registerPressed = true;
    if (this.registrationForm.valid) {
      this.loadingState.set(LoadingState.LOADING);
      const user = new User();
      user.firstname = this.registrationForm.get('firstname').value;
      user.lastname = this.registrationForm.get('lastname').value;
      user.email = (
        this.registrationForm.get('emails.email').value as string
      ).toLowerCase();
      user.password = this.registrationForm.get('passwords').value.password;
      this.usersService.registerUser(user).subscribe({
        next: () => {
          this.store.dispatch(toastNotification('USER_REGISTERED'));
          this.router.navigate(['/register-check-mailbox']);
          this.loadingState.set(LoadingState.DEFAULT);
        },
        error: () => this.loadingState.set(LoadingState.DEFAULT),
      });
    } else {
      this.formDirective.markAsTouched();
    }
  }

  /**
   * Creates an inactive passkey account and sends the same activation mail as password signup.
   */
  public async registerWithPasskey() {
    this.registerPressed = true;
    if (!this.profileValid()) {
      this.markProfileTouched();
      return;
    }
    this.passkeyLoading.set(true);
    try {
      const options = await firstValueFrom(
        this.passkeys.signupOptions({
          firstname: this.registrationForm.get('firstname').value,
          lastname: this.registrationForm.get('lastname').value,
          email: (
            this.registrationForm.get('emails.email').value as string
          ).toLowerCase(),
        }),
      );
      const credential = await createPasskey(options);
      await firstValueFrom(
        this.passkeys.signupVerify(
          credential,
          this.translocoService.translate(
            marker('accountPasskeys.defaultName'),
          ),
        ),
      );
      this.store.dispatch(toastNotification('USER_REGISTERED'));
      await this.router.navigate(['/register-check-mailbox']);
    } catch (error) {
      if (!isPasskeyCancellation(error) && !isTooManyRequests(error)) {
        this.store.dispatch(toastNotification('PASSKEY_ERROR'));
      }
    } finally {
      this.passkeyLoading.set(false);
    }
  }

  private buildForm() {
    this.registrationForm = this.fb.group({
      firstname: [
        null,
        [Validators.required, Validators.maxLength(120), personNameValidator()],
      ],
      lastname: [
        null,
        [Validators.required, Validators.maxLength(120), personNameValidator()],
      ],
      emails: this.fb.group(
        {
          email: [
            null,
            [
              Validators.required,
              Validators.pattern(emailRegex),
              Validators.maxLength(120),
            ],
          ],
          emailConfirm: [
            null,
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
      passwords: [null],
    });
  }

  private markProfileTouched(): void {
    this.registrationForm.get('firstname').markAsTouched();
    this.registrationForm.get('lastname').markAsTouched();
    this.registrationForm.get('emails').markAllAsTouched();
  }

  private currentPasswordUserInputs(): string[] {
    return [
      this.registrationForm?.get('firstname')?.value,
      this.registrationForm?.get('lastname')?.value,
      this.registrationForm?.get('emails.email')?.value,
    ].filter((value): value is string => !!value);
  }

  /**
   * Name and email only. A passkey account has no password.
   */
  private profileValid(): boolean {
    return (
      this.registrationForm.get('firstname').valid &&
      this.registrationForm.get('lastname').valid &&
      this.registrationForm.get('emails').valid
    );
  }

  public emailsDontMatch(): boolean {
    if (
      this.registrationForm.get('emails.email').pristine ||
      this.registrationForm.get('emails.emailConfirm').pristine
    ) {
      return false;
    }
    return (
      this.registrationForm.get('emails').errors &&
      this.registrationForm.get('emails').errors['emailsMatch']
    );
  }
}

/** The interceptor already shows the rate-limit message. */
function isTooManyRequests(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'error' in error &&
    (error as { error?: { message?: string } }).error?.message ===
      'TOO_MANY_REQUESTS'
  );
}
