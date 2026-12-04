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
import { ActivatedRoute } from '@angular/router';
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
import { AuthCrudService } from '../../../services/crud/auth-crud.service';
import { FormDirective } from '../../shared/forms/form.directive';
import { ControlGroupDirective } from '../../shared/forms/control-group.directive';
import { FormControlDirective } from '../../shared/forms/form-control.directive';
import { IfErrorDirective } from '../../shared/forms/if-error.directive';
import { PasswordInputComponent } from '../../shared/forms/controls/password-input/password-input.component';
import { TwoFactorPromptComponent } from '../two-factor-prompt/two-factor-prompt.component';

/**
 * The activation link plus the password signs the person in.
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
  public readonly submitting = signal(false);
  public readonly challenge = signal<TwoFactorChallenge | null>(null);

  private activationHash = '';
  private authCrud = inject(AuthCrudService);
  private route = inject(ActivatedRoute);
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
    this.activationHash = this.route.snapshot.params['hash'] ?? '';
    if (!this.activationHash) {
      this.loading.set(false);
      this.error.set(true);
      return;
    }
    this.authCrud.activationDetails(this.activationHash).subscribe({
      next: (response) => {
        this.loginForm.get('email').setValue(response.email);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.error.set(true);
      },
    });
  }

  /**
   * Checks the password, activates the account, and starts the session.
   */
  public login() {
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
}
