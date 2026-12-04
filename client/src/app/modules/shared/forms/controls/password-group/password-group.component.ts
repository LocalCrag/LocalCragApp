import {
  Component,
  effect,
  forwardRef,
  inject,
  input,
  signal,
  ViewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  ControlValueAccessor,
  FormBuilder,
  FormGroup,
  NG_VALIDATORS,
  NG_VALUE_ACCESSOR,
  ReactiveFormsModule,
  ValidationErrors,
  Validator,
  Validators,
} from '@angular/forms';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { HlmAlert } from '@spartan-ng/helm/alert';
import {
  MIN_PASSWORD_LENGTH,
  passwordStrengthValidator,
} from '../../../../../utility/password-strength';
import { passwordsValidator } from '../../../../../utility/validators/passwords.validator';
import { ControlGroupDirective } from '../../control-group.directive';
import { FormControlDirective } from '../../form-control.directive';
import { FormDirective } from '../../form.directive';
import { FormService } from '../../form.service';
import { IfErrorDirective } from '../../if-error.directive';
import { PasswordStrengthComponent } from '../../../components/password-strength/password-strength.component';
import { PasswordInputComponent } from '../password-input/password-input.component';

export interface PasswordGroupValue {
  password: string;
  passwordConfirm: string;
}

/**
 * New password, confirmation, and strength meter.
 * The parent form reads `{ password, passwordConfirm }`.
 */
@Component({
  selector: 'lc-password-group',
  templateUrl: './password-group.component.html',
  styleUrl: './password-group.component.scss',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => PasswordGroupComponent),
      multi: true,
    },
    {
      provide: NG_VALIDATORS,
      useExisting: forwardRef(() => PasswordGroupComponent),
      multi: true,
    },
  ],
  imports: [
    ReactiveFormsModule,
    TranslocoPipe,
    HlmAlert,
    FormDirective,
    ControlGroupDirective,
    FormControlDirective,
    IfErrorDirective,
    PasswordInputComponent,
    PasswordStrengthComponent,
  ],
})
export class PasswordGroupComponent implements ControlValueAccessor, Validator {
  readonly passwordPlaceholder = input('');
  readonly confirmPlaceholder = input('');
  readonly passwordCy = input<string | null>(null);
  readonly confirmCy = input<string | null>(null);
  readonly userInputs = input<string[]>([]);
  /** Set after the parent submit so a mismatch can be shown. */
  readonly submitted = input(false);

  @ViewChild(FormDirective) private formDirective: FormDirective;

  protected readonly form: FormGroup;
  protected readonly password = signal('');
  protected readonly minLength = MIN_PASSWORD_LENGTH;

  private writing = false;
  private onChange: (value: PasswordGroupValue) => void = () => {};
  private onTouched: () => void = () => {};
  private validatorChange: () => void = () => {};
  private translocoService = inject(TranslocoService);

  constructor() {
    const fb = inject(FormBuilder);
    // The parent form marks its own fields. Forward that to the fields here.
    inject(FormService).addControlGroupService({
      markAsTouched: () => this.formDirective?.markAsTouched(),
    });
    this.form = fb.group(
      {
        password: [
          '',
          [
            Validators.required,
            Validators.minLength(MIN_PASSWORD_LENGTH),
            Validators.maxLength(120),
          ],
          [
            passwordStrengthValidator(
              () => this.translocoService.getActiveLang(),
              () => this.userInputs(),
            ),
          ],
        ],
        passwordConfirm: [
          '',
          [
            Validators.required,
            Validators.minLength(MIN_PASSWORD_LENGTH),
            Validators.maxLength(120),
          ],
        ],
      },
      { validators: passwordsValidator() },
    );
    this.form
      .get('password')
      .valueChanges.pipe(takeUntilDestroyed())
      .subscribe((value: string) => this.password.set(value ?? ''));
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => {
      if (this.writing) {
        return;
      }
      this.onChange(value);
      this.onTouched();
    });
    this.form.statusChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.validatorChange());
    this.translocoService.langChanges$
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.form.get('password').updateValueAndValidity());
    effect(() => {
      this.userInputs();
      if (!this.form.get('password').value) {
        return;
      }
      this.form.get('password').updateValueAndValidity();
    });
  }

  writeValue(value: PasswordGroupValue | null): void {
    this.writing = true;
    this.form.patchValue(
      {
        password: value?.password ?? '',
        passwordConfirm: value?.passwordConfirm ?? '',
      },
      { emitEvent: false },
    );
    this.password.set(value?.password ?? '');
    this.writing = false;
  }

  registerOnChange(fn: (value: PasswordGroupValue) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    if (isDisabled) {
      this.form.disable({ emitEvent: false });
      return;
    }
    this.form.enable({ emitEvent: false });
  }

  validate(): ValidationErrors | null {
    return this.form.status === 'VALID' ? null : { passwordGroup: true };
  }

  registerOnValidatorChange(fn: () => void): void {
    this.validatorChange = fn;
  }

  protected mismatch(): boolean {
    if (
      this.form.get('password').pristine ||
      this.form.get('passwordConfirm').pristine
    ) {
      return false;
    }
    return !!this.form.errors?.['passwordsMatch'];
  }
}
