import {
  Component,
  DestroyRef,
  HostBinding,
  OnDestroy,
  OnInit,
  ViewChild,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormDirective } from '../../shared/forms/form.directive';
import {
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Observable, Subscription, of } from 'rxjs';
import { LoadingState } from '../../../enums/loading-state';
import { ActivatedRoute, Router } from '@angular/router';
import { select, Store } from '@ngrx/store';
import { AppState } from '../../../ngrx/reducers';
import {
  selectIsLoggedIn,
  selectResetPasswordLoadingState,
  selectTwoFactorChallenge,
} from '../../../ngrx/selectors/auth.selectors';
import { TwoFactorPromptComponent } from '../two-factor-prompt/two-factor-prompt.component';
import { TwoFactorChallenge } from '../../../models/two-factor-challenge';
import { take } from 'rxjs/operators';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { resetPassword } from 'src/app/ngrx/actions/auth.actions';
import { passwordsValidator } from '../../../utility/validators/passwords.validator';
import { Title } from '@angular/platform-browser';
import {
  TranslocoDirective,
  TranslocoPipe,
  TranslocoService,
} from '@jsverse/transloco';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { HlmAlert } from '@spartan-ng/helm/alert';
import { HlmButton } from '@spartan-ng/helm/button';
import { ControlGroupDirective } from '../../shared/forms/control-group.directive';
import { PasswordInputComponent } from '../../shared/forms/controls/password-input/password-input.component';
import { FormControlDirective } from '../../shared/forms/form-control.directive';
import { IfErrorDirective } from '../../shared/forms/if-error.directive';
import { PasswordStrengthComponent } from '../../shared/components/password-strength/password-strength.component';
import { AsyncPipe } from '@angular/common';

@Component({
  selector: 'lc-reset-password',
  templateUrl: './reset-password.component.html',
  styleUrls: ['./reset-password.component.scss'],
  imports: [
    TranslocoDirective,
    TranslocoPipe,
    ReactiveFormsModule,
    FormDirective,
    ControlGroupDirective,
    HlmButton,
    HlmAlert,
    FormControlDirective,
    IfErrorDirective,
    PasswordInputComponent,
    PasswordStrengthComponent,
    AsyncPipe,
    TwoFactorPromptComponent,
  ],
})
export class ResetPasswordComponent implements OnInit, OnDestroy {
  @HostBinding('class.auth-view') authView: boolean = true;

  @ViewChild(FormDirective) formDirective: FormDirective;

  public resetPasswordForm: FormGroup;
  public loadingState$: Observable<LoadingState>;
  public loadingStates = LoadingState;
  public challenge$: Observable<TwoFactorChallenge | null> = of(null);
  public resetPasswordPressed = false;
  public readonly newPassword = signal('');
  public routeParamSubscription: Subscription;

  private resetPasswordHash: string;
  private route = inject(ActivatedRoute);
  private store = inject<Store<AppState>>(Store);
  private router = inject(Router);
  private title = inject(Title);
  private translocoService = inject(TranslocoService);
  private fb = inject(FormBuilder);
  private destroyRef = inject(DestroyRef);

  /**
   * Builds the form on component initialization.
   */
  ngOnInit() {
    this.challenge$ = this.store.pipe(select(selectTwoFactorChallenge));
    // Only logged-out users can use this: Redirect to home if logged in
    this.store
      .pipe(select(selectIsLoggedIn), take(1))
      .subscribe((isLoggedIn) => {
        if (isLoggedIn) {
          this.router.navigate(['/']);
          this.store.dispatch(
            toastNotification('LOG_OUT_TO_USE_THIS_FUNCTION'),
          );
        }
      });
    this.buildForm();
    this.resetPasswordForm
      .get('newPasswords.password')
      .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((value: string) => this.newPassword.set(value ?? ''));
    this.routeParamSubscription = this.route.params
      .pipe(take(1))
      .subscribe((params) => {
        this.resetPasswordHash = params['hash'];
      });
    this.loadingState$ = this.store.pipe(
      select(selectResetPasswordLoadingState),
    );
    this.store.select(selectInstanceName).subscribe((instanceName) => {
      this.title.setTitle(
        `${this.translocoService.translate(marker('resetPasswordBrowserTitle'))} - ${instanceName}`,
      );
    });
  }

  /**
   * Unsubscribes from subscriptions on component destruction.
   */
  ngOnDestroy() {
    this.routeParamSubscription.unsubscribe();
  }

  /**
   * Reset the password
   */
  public resetPassword() {
    this.resetPasswordPressed = true;
    if (this.resetPasswordForm.valid) {
      this.store.dispatch(
        resetPassword({
          password: this.resetPasswordForm.get('newPasswords.password').value,
          resetPasswordHash: this.resetPasswordHash,
        }),
      );
    } else {
      this.formDirective.markAsTouched();
    }
  }

  /**
   * Check if the passwords don't match.
   *
   * @return Returns true if the passwords don't match.
   */
  public passwordsDontMatch(): boolean {
    if (
      this.resetPasswordForm.get('newPasswords.password').pristine ||
      this.resetPasswordForm.get('newPasswords.passwordConfirm').pristine
    ) {
      return false;
    }
    return (
      this.resetPasswordForm.get('newPasswords').errors &&
      this.resetPasswordForm.get('newPasswords').errors['passwordsMatch']
    );
  }

  /**
   * Builds the reset password form.
   */
  private buildForm() {
    this.resetPasswordForm = this.fb.group({
      newPasswords: this.fb.group(
        {
          password: [
            '',
            [
              Validators.required,
              Validators.minLength(8),
              Validators.maxLength(120),
            ],
          ],
          passwordConfirm: [
            '',
            [
              Validators.required,
              Validators.minLength(8),
              Validators.maxLength(120),
            ],
          ],
        },
        {
          validators: passwordsValidator(),
        },
      ),
    });
  }
}
