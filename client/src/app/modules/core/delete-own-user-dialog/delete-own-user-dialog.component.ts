import { Component, OnInit, inject, signal } from '@angular/core';
import {
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { FormDirective } from '../../shared/forms/form.directive';
import { ControlGroupDirective } from '../../shared/forms/control-group.directive';
import { FormControlDirective } from '../../shared/forms/form-control.directive';
import { BrnDialogRef, injectBrnDialogContext } from '@spartan-ng/brain/dialog';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmInput } from '@spartan-ng/helm/input';
import { PasswordInputComponent } from '../../shared/forms/controls/password-input/password-input.component';
import { SecondFactorCodeComponent } from '../second-factor-code/second-factor-code.component';

/**
 * What the dialog closes with: false, or the password when the account has one,
 * with the second-factor code when the account has a second factor.
 */
export type DeleteOwnUserDialogResult =
  false | { password: string | null; secondFactorCode: string | null };

@Component({
  selector: 'lc-delete-own-user-dialog',
  templateUrl: './delete-own-user-dialog.component.html',
  standalone: true,
  imports: [
    HlmInput,
    HlmButton,
    TranslocoDirective,
    ReactiveFormsModule,
    FormDirective,
    ControlGroupDirective,
    FormControlDirective,
    PasswordInputComponent,
    SecondFactorCodeComponent,
  ],
})
export class DeleteOwnUserDialogComponent implements OnInit {
  public form: FormGroup;
  public email: string;
  public hasPassword = true;
  public secondFactorCode = signal('');

  private fb = inject(FormBuilder);
  private readonly dialogContext = injectBrnDialogContext<{
    email?: string;
    hasPassword?: boolean;
  }>();
  private ref = inject(BrnDialogRef<DeleteOwnUserDialogResult>);

  ngOnInit(): void {
    this.email = this.dialogContext.email ?? '';
    this.hasPassword = this.dialogContext.hasPassword !== false;
    this.form = this.fb.group({
      email: ['', [Validators.required]],
      password: ['', this.hasPassword ? [Validators.required] : []],
    });
  }

  get emailMatches(): boolean {
    return (this.form.get('email')?.value ?? '') === this.email;
  }

  cancel() {
    this.ref.close(false);
  }

  confirm() {
    if (this.form.valid && this.emailMatches) {
      this.ref.close({
        password: this.hasPassword ? this.form.get('password').value : null,
        secondFactorCode: this.hasPassword
          ? this.secondFactorCode().trim() || null
          : null,
      });
    }
  }
}
