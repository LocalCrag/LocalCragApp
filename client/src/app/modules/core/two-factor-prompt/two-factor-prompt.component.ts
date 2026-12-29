import {
  Component,
  DestroyRef,
  OnInit,
  ViewChild,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Store } from '@ngrx/store';
import { TranslocoDirective, TranslocoPipe } from '@jsverse/transloco';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmInput } from '@spartan-ng/helm/input';
import {
  clearTwoFactorChallenge,
  loginSuccess,
  updateTwoFactorChallenge,
} from '../../../ngrx/actions/auth.actions';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { AppState } from '../../../ngrx/reducers';
import { selectTwoFactorChallenge } from '../../../ngrx/selectors/auth.selectors';
import { TwoFactorChallenge } from '../../../models/two-factor-challenge';
import { AuthCrudService } from '../../../services/crud/auth-crud.service';
import { FormDirective } from '../../shared/forms/form.directive';
import { ControlGroupDirective } from '../../shared/forms/control-group.directive';
import { FormControlDirective } from '../../shared/forms/form-control.directive';
import { IfErrorDirective } from '../../shared/forms/if-error.directive';

@Component({
  selector: 'lc-two-factor-prompt',
  templateUrl: './two-factor-prompt.component.html',
  styleUrl: './two-factor-prompt.component.scss',
  imports: [
    TranslocoDirective,
    TranslocoPipe,
    ReactiveFormsModule,
    FormDirective,
    ControlGroupDirective,
    FormControlDirective,
    IfErrorDirective,
    HlmInput,
    HlmButton,
  ],
})
export class TwoFactorPromptComponent implements OnInit {
  @ViewChild(FormDirective) formDirective: FormDirective;

  public challenge = signal<TwoFactorChallenge | null>(null);
  public submitting = signal(false);
  public sending = signal(false);

  private fb = inject(FormBuilder);
  private store = inject<Store<AppState>>(Store);
  private auth = inject(AuthCrudService);
  private destroyRef = inject(DestroyRef);

  public form: FormGroup = this.fb.group({
    code: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
  });

  ngOnInit(): void {
    this.store
      .select(selectTwoFactorChallenge)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((challenge) => {
        this.challenge.set(challenge);
      });
  }

  /**
   * Keys built at runtime, listed for transloco-keys-manager:
   * t(twoFactor.eitherDescription)
   * t(twoFactor.emailDescription)
   * t(twoFactor.authenticatorDescription)
   */
  public descriptionKey(): string {
    const challenge = this.challenge();
    if (challenge?.totpEnabled && challenge.emailTwoFactorEnabled) {
      return 'eitherDescription';
    }
    if (challenge?.emailTwoFactorEnabled) {
      return 'emailDescription';
    }
    return 'authenticatorDescription';
  }

  public submit(): void {
    const challenge = this.challenge();
    if (!challenge || this.form.invalid) {
      this.formDirective.markAsTouched();
      return;
    }
    this.submitting.set(true);
    const token = challenge.challengeToken;
    this.auth.verifyTwoFactor(token, this.form.value.code).subscribe({
      next: (loginResponse) => {
        this.store.dispatch(loginSuccess({ loginResponse }));
      },
      error: (error: HttpErrorResponse) => {
        this.submitting.set(false);
        if (error.error?.message === 'TWO_FACTOR_CHALLENGE_INVALID') {
          this.store.dispatch(clearTwoFactorChallenge());
        }
      },
    });
  }

  public sendEmail(): void {
    const challenge = this.challenge();
    if (!challenge) {
      return;
    }
    this.sending.set(true);
    this.auth.sendTwoFactorEmail(challenge.challengeToken).subscribe({
      next: () => {
        this.sending.set(false);
        this.store.dispatch(toastNotification('TWO_FACTOR_EMAIL_SENT'));
        this.store.dispatch(
          updateTwoFactorChallenge({
            challenge: { ...challenge, emailSent: true },
          }),
        );
      },
      error: () => {
        this.sending.set(false);
      },
    });
  }

  public back(): void {
    this.store.dispatch(clearTwoFactorChallenge());
  }
}
