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
import { Router } from '@angular/router';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import {
  TranslocoDirective,
  TranslocoPipe,
  TranslocoService,
} from '@jsverse/transloco';
import { Store } from '@ngrx/store';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmInput } from '@spartan-ng/helm/input';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { AuthCrudService } from '../../../services/crud/auth-crud.service';
import { FormDirective } from '../../shared/forms/form.directive';
import { ControlGroupDirective } from '../../shared/forms/control-group.directive';
import { FormControlDirective } from '../../shared/forms/form-control.directive';
import { IfErrorDirective } from '../../shared/forms/if-error.directive';

/**
 * Asks for a new activation mail. The server answers the same way when it sends nothing.
 */
@Component({
  selector: 'lc-resend-activation',
  templateUrl: './resend-activation.component.html',
  styleUrl: './resend-activation.component.scss',
  imports: [
    TranslocoDirective,
    TranslocoPipe,
    ReactiveFormsModule,
    HlmInput,
    HlmButton,
    FormDirective,
    ControlGroupDirective,
    FormControlDirective,
    IfErrorDirective,
  ],
})
export class ResendActivationComponent implements OnInit {
  @HostBinding('class.auth-view') authView: boolean = true;

  @ViewChild(FormDirective) formDirective: FormDirective;

  public resendForm: FormGroup;
  public readonly submitting = signal(false);

  private title = inject(Title);
  private store = inject(Store);
  private translocoService = inject(TranslocoService);
  private fb = inject(FormBuilder);
  private authCrud = inject(AuthCrudService);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  ngOnInit() {
    this.store
      .select(selectInstanceName)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((instanceName) => {
        this.title.setTitle(
          `${this.translocoService.translate(marker('resendActivationBrowserTitle'))} - ${instanceName}`,
        );
      });
    this.resendForm = this.fb.group({
      email: ['', [Validators.required, Validators.maxLength(120)]],
    });
  }

  /**
   * Requests a new activation mail, then shows the same mailbox page as registration.
   */
  public requestActivationMail() {
    if (this.resendForm.invalid) {
      this.formDirective.markAsTouched();
      return;
    }
    this.submitting.set(true);
    // Autofill and copy-paste often add a space that matches no account.
    const email = (this.resendForm.get('email').value as string)
      .trim()
      .toLowerCase();
    this.authCrud
      .resendActivation(email)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          void this.router.navigate(['/register-check-mailbox']);
        },
        error: () => this.submitting.set(false),
      });
  }
}
