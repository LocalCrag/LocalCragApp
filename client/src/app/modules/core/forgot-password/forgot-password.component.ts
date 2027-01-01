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
import {
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Observable } from 'rxjs';
import { select, Store } from '@ngrx/store';
import { AppState } from '../../../ngrx/reducers';
import { LoadingState } from '../../../enums/loading-state';
import { selectForgotPasswordLoadingState } from '../../../ngrx/selectors/auth.selectors';
import { forgotPassword } from '../../../ngrx/actions/auth.actions';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { Title } from '@angular/platform-browser';
import {
  TranslocoDirective,
  TranslocoPipe,
  TranslocoService,
} from '@jsverse/transloco';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmInput } from '@spartan-ng/helm/input';
import { AsyncPipe } from '@angular/common';
import { ControlGroupDirective } from '../../shared/forms/control-group.directive';
import { FormControlDirective } from '../../shared/forms/form-control.directive';
import { IfErrorDirective } from '../../shared/forms/if-error.directive';

/**
 * A component that shows a form for requesting a reset password link per mail.
 */
@Component({
  selector: 'lc-forgot-password',
  templateUrl: './forgot-password.component.html',
  styleUrls: ['./forgot-password.component.scss'],
  imports: [
    TranslocoDirective,
    TranslocoPipe,
    ReactiveFormsModule,
    HlmInput,
    HlmButton,
    AsyncPipe,
    FormDirective,
    ControlGroupDirective,
    FormControlDirective,
    IfErrorDirective,
  ],
})
export class ForgotPasswordComponent implements OnInit {
  @HostBinding('class.auth-view') authView: boolean = true;

  @ViewChild(FormDirective) formDirective: FormDirective;

  public forgotPasswordForm: FormGroup;
  public loadingState$: Observable<LoadingState>;
  public loadingStates = LoadingState;

  private title = inject(Title);
  private destroyRef = inject(DestroyRef);
  private store = inject<Store<AppState>>(Store);
  private translocoService = inject(TranslocoService);
  private fb = inject(FormBuilder);

  /**
   * Builds the form on component initialization.
   */
  ngOnInit() {
    this.store
      .select(selectInstanceName)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((instanceName) => {
        this.title.setTitle(
          `${this.translocoService.translate(marker('forgotPasswordBrowserTitle'))} - ${instanceName}`,
        );
      });
    this.buildForm();
    this.loadingState$ = this.store.pipe(
      select(selectForgotPasswordLoadingState),
    );
  }

  /**
   * Requests a reset password mail.
   */
  public requestResetPasswordMail() {
    if (this.forgotPasswordForm.valid) {
      this.store.dispatch(
        forgotPassword({
          // Autofill and copy-paste often add a space that matches no account.
          email: (this.forgotPasswordForm.get('email').value as string)
            .trim()
            .toLowerCase(),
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
    this.forgotPasswordForm = this.fb.group({
      email: ['', [Validators.required, Validators.maxLength(120)]],
    });
  }
}
