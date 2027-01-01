import { takeOneTimeToken } from '../../../utility/one-time-token-url';
import {
  Component,
  DestroyRef,
  HostBinding,
  OnInit,
  ViewChild,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormDirective } from '../../shared/forms/form.directive';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Observable, of } from 'rxjs';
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
import { Title } from '@angular/platform-browser';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { HlmButton } from '@spartan-ng/helm/button';
import { PasswordGroupComponent } from '../../shared/forms/controls/password-group/password-group.component';
import { AsyncPipe } from '@angular/common';

/**
 * The reset id from the mail link, kept after the address bar is cleared.
 * A full page load starts empty, so a refresh does not bring the id back.
 */
let pendingResetPasswordHash = '';

@Component({
  selector: 'lc-reset-password',
  templateUrl: './reset-password.component.html',
  styleUrls: ['./reset-password.component.scss'],
  imports: [
    TranslocoDirective,
    ReactiveFormsModule,
    FormDirective,
    HlmButton,
    PasswordGroupComponent,
    AsyncPipe,
    TwoFactorPromptComponent,
  ],
})
export class ResetPasswordComponent implements OnInit {
  @HostBinding('class.auth-view') authView: boolean = true;

  @ViewChild(FormDirective) formDirective: FormDirective;

  public resetPasswordForm: FormGroup;
  public loadingState$: Observable<LoadingState>;
  public loadingStates = LoadingState;
  public challenge$: Observable<TwoFactorChallenge | null> = of(null);
  public resetPasswordPressed = false;

  private resetPasswordHash = '';
  private route = inject(ActivatedRoute);
  private store = inject<Store<AppState>>(Store);
  private router = inject(Router);
  private title = inject(Title);
  private destroyRef = inject(DestroyRef);
  private translocoService = inject(TranslocoService);
  private fb = inject(FormBuilder);

  /**
   * Builds the form on component initialization.
   */
  ngOnInit() {
    this.captureResetHash();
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
    this.loadingState$ = this.store.pipe(
      select(selectResetPasswordLoadingState),
    );
    this.store
      .select(selectInstanceName)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((instanceName) => {
        this.title.setTitle(
          `${this.translocoService.translate(marker('resetPasswordBrowserTitle'))} - ${instanceName}`,
        );
      });
  }

  /**
   * Reads the reset id from the fragment or a legacy path, then drops it from the address bar.
   * The fragment is never sent to the server. Replacing the history entry keeps it out of the back stack.
   * On a page load, main.ts has already taken the id out of the address, so it comes from there.
   */
  private captureResetHash() {
    const captured = takeOneTimeToken('reset-password');
    const pathHash = this.route.snapshot.paramMap.get('hash');
    const fragment = this.route.snapshot.fragment;
    if (captured || pathHash || fragment) {
      pendingResetPasswordHash = captured || pathHash || fragment || '';
    }
    this.resetPasswordHash = pendingResetPasswordHash;
    if (pathHash || fragment) {
      void this.router.navigate(['/reset-password'], { replaceUrl: true });
    }
  }

  /**
   * Reset the password
   */
  public resetPassword() {
    this.resetPasswordPressed = true;
    if (this.resetPasswordForm.valid) {
      this.store.dispatch(
        resetPassword({
          password: this.resetPasswordForm.get('newPasswords').value.password,
          resetPasswordHash: this.resetPasswordHash,
        }),
      );
    } else {
      this.formDirective.markAsTouched();
    }
  }

  /**
   * Builds the reset password form.
   */
  private buildForm() {
    this.resetPasswordForm = this.fb.group({
      newPasswords: [null],
    });
  }
}
