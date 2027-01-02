import { takeOneTimeToken } from '../../../utility/one-time-token-url';
import {
  Component,
  DestroyRef,
  HostBinding,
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
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import {
  TranslocoDirective,
  TranslocoPipe,
  TranslocoService,
} from '@jsverse/transloco';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { select, Store } from '@ngrx/store';
import { HlmAlert } from '@spartan-ng/helm/alert';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmSpinner } from '@spartan-ng/helm/spinner';
import {
  loginSuccess,
  loginTwoFactorRequired,
} from '../../../ngrx/actions/auth.actions';
import { AppState } from '../../../ngrx/reducers';
import { selectTwoFactorChallenge } from '../../../ngrx/selectors/auth.selectors';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import {
  isTwoFactorChallenge,
  TwoFactorChallenge,
} from '../../../models/two-factor-challenge';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { AuthCrudService } from '../../../services/crud/auth-crud.service';
import { PasskeyService } from '../../../services/crud/passkey.service';
import { getPasskey, isPasskeyCancellation } from '../../../utility/webauthn';
import { FormDirective } from '../../shared/forms/form.directive';
import { ControlGroupDirective } from '../../shared/forms/control-group.directive';
import { FormControlDirective } from '../../shared/forms/form-control.directive';
import { IfErrorDirective } from '../../shared/forms/if-error.directive';
import { PasswordInputComponent } from '../../shared/forms/controls/password-input/password-input.component';
import { TwoFactorPromptComponent } from '../two-factor-prompt/two-factor-prompt.component';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

/**
 * The activation id from the mail link, kept after the address bar is cleared.
 * A full page load starts empty, so a refresh does not bring the id back.
 */
let pendingActivationHash = '';

/**
 * The activation link plus the signup secret signs the person in.
 * A password account re-enters that password. A passkey account confirms the passkey.
 */
@Component({
  selector: 'lc-activate-account',
  imports: [
    ControlGroupDirective,
    FormControlDirective,
    FormDirective,
    HlmAlert,
    HlmButton,
    HlmInput,
    HlmSpinner,
    IfErrorDirective,
    PasswordInputComponent,
    ReactiveFormsModule,
    TranslocoDirective,
    TranslocoPipe,
    TwoFactorPromptComponent,
    RouterLink,
    LoadErrorComponent,
  ],
  templateUrl: './activate-account.component.html',
  styleUrl: './activate-account.component.scss',
})
export class ActivateAccountComponent implements OnInit {
  @HostBinding('class.auth-view') authView: boolean = true;

  @ViewChild(FormDirective) formDirective: FormDirective;

  public loginForm: FormGroup;
  public readonly loading = signal(true);
  public readonly error = signal(false);
  /** True after the check of the link failed for a reason other than the link. */
  public readonly loadFailed = signal(false);
  public readonly submitting = signal(false);
  public readonly passkeyAccount = signal(false);
  public readonly challenge = signal<TwoFactorChallenge | null>(null);

  private activationHash = '';
  private authCrud = inject(AuthCrudService);
  private passkeys = inject(PasskeyService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private store = inject<Store<AppState>>(Store);
  private fb = inject(FormBuilder);
  private destroyRef = inject(DestroyRef);
  private translocoService = inject(TranslocoService);
  private title = inject(Title);

  ngOnInit(): void {
    this.store
      .pipe(
        select(selectTwoFactorChallenge),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((challenge) => this.challenge.set(challenge));
    this.loginForm = this.fb.group({
      email: ['', [Validators.required, Validators.maxLength(120)]],
      password: ['', [Validators.required, Validators.maxLength(120)]],
    });
    this.store
      .select(selectInstanceName)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((instanceName) => {
        this.title.setTitle(
          `${this.translocoService.translate(marker('activateAccount.activateAccountTitle'))} - ${instanceName}`,
        );
      });
    this.captureActivationHash();
    if (!this.activationHash) {
      this.loading.set(false);
      this.error.set(true);
      return;
    }
    this.loadActivationDetails();
  }

  /** Checks the link. Also called to try again after a failed check. */
  public loadActivationDetails(): void {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.authCrud
      .activationDetails(this.activationHash)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.passkeyAccount.set(!response.hasPassword);
          if (!response.hasPassword) {
            this.loginForm.get('password').clearValidators();
            this.loginForm.get('password').updateValueAndValidity();
          }
          this.loading.set(false);
        },
        error: (e) => {
          this.loading.set(false);
          // Only a client error says that the link is not valid. A server or
          // network error says nothing about the link.
          if (e?.status >= 400 && e?.status < 500) {
            this.error.set(true);
          } else {
            this.loadFailed.set(true);
          }
        },
      });
  }

  /**
   * Reads the activation id from the fragment or a legacy path, then drops it from the address bar.
   * The fragment is never sent to the server. Replacing the history entry keeps it out of the back stack.
   * On a page load, main.ts has already taken the id out of the address, so it comes from there.
   */
  private captureActivationHash() {
    const captured = takeOneTimeToken('activate-account');
    const pathHash = this.route.snapshot.paramMap.get('hash');
    const fragment = this.route.snapshot.fragment;
    if (captured || pathHash || fragment) {
      pendingActivationHash = captured || pathHash || fragment || '';
    }
    this.activationHash = pendingActivationHash;
    if (pathHash || fragment) {
      void this.router.navigate(['/activate-account'], { replaceUrl: true });
    }
  }

  /**
   * Checks the password, activates the account, and starts the session.
   * A passkey account confirms the passkey instead.
   */
  public login() {
    if (this.passkeyAccount()) {
      void this.activateWithPasskey();
      return;
    }
    if (!this.loginForm.valid) {
      this.formDirective.markAsTouched();
      return;
    }
    this.submitting.set(true);
    const email = (this.loginForm.get('email').value as string).toLowerCase();
    const password = this.loginForm.get('password').value as string;
    this.authCrud
      .activateAccount(this.activationHash, email, password)
      .subscribe({
        next: (result) => {
          this.submitting.set(false);
          if (isTwoFactorChallenge(result)) {
            this.store.dispatch(loginTwoFactorRequired({ challenge: result }));
            return;
          }
          this.store.dispatch(loginSuccess({ loginResponse: result }));
        },
        error: () => this.submitting.set(false),
      });
  }

  /**
   * Confirms the passkey created at signup, then activates the account and signs in.
   */
  public async activateWithPasskey() {
    if (this.loginForm.get('email').invalid) {
      this.loginForm.get('email').markAsTouched();
      return;
    }
    this.submitting.set(true);
    try {
      const options = await firstValueFrom(this.passkeys.loginOptions());
      const credential = await getPasskey(options);
      const email = (this.loginForm.get('email').value as string).toLowerCase();
      const result = await firstValueFrom(
        this.authCrud.activateWithPasskey(
          this.activationHash,
          email,
          credential,
        ),
      );
      if (isTwoFactorChallenge(result)) {
        this.store.dispatch(loginTwoFactorRequired({ challenge: result }));
        return;
      }
      this.store.dispatch(loginSuccess({ loginResponse: result }));
    } catch (error) {
      if (!isPasskeyCancellation(error) && !isTooManyRequests(error)) {
        this.store.dispatch(toastNotification('PASSKEY_ERROR'));
      }
    } finally {
      this.submitting.set(false);
    }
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
