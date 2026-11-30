import { Component, effect, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import {
  PasswordScore,
  configurePasswordStrength,
  scorePassword,
} from '../../../../utility/password-strength';

/**
 * zxcvbn meter for a password the user is choosing.
 *
 * t(passwordStrength.strength0, passwordStrength.strength1, passwordStrength.strength2, passwordStrength.strength3, passwordStrength.strength4)
 */
@Component({
  selector: 'lc-password-strength',
  templateUrl: './password-strength.component.html',
  styleUrl: './password-strength.component.scss',
  imports: [TranslocoDirective],
})
export class PasswordStrengthComponent {
  readonly password = input('');
  readonly userInputs = input<string[]>([]);

  protected readonly passwordScore = signal<PasswordScore | null>(null);

  private translocoService = inject(TranslocoService);

  constructor() {
    void this.useStrengthLanguage(this.translocoService.getActiveLang());
    this.translocoService.langChanges$
      .pipe(takeUntilDestroyed())
      .subscribe((language) => {
        void this.useStrengthLanguage(language);
      });
    effect(() => {
      this.password();
      this.userInputs();
      this.refreshStrength();
    });
  }

  protected strengthKey(): string {
    return `strength${this.passwordScore()?.score ?? 0}`;
  }

  private async useStrengthLanguage(language: string): Promise<void> {
    await configurePasswordStrength(language);
    this.refreshStrength();
  }

  private refreshStrength(): void {
    this.passwordScore.set(scorePassword(this.password(), this.userInputs()));
  }
}
