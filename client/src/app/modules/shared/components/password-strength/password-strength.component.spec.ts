import { ApplicationInitStatus, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslocoService, TranslocoTestingModule } from '@jsverse/transloco';
import { vi } from 'vitest';
import { PasswordStrengthComponent } from './password-strength.component';

@Component({
  imports: [PasswordStrengthComponent],
  template: `<lc-password-strength
    [password]="password()"
    [userInputs]="userInputs()"
  />`,
})
class HostComponent {
  readonly password = signal('');
  readonly userInputs = signal<string[]>([]);
}

const strengthLabels = {
  'passwordStrength.strength0': 'Very weak',
  'passwordStrength.strength1': 'Weak',
  'passwordStrength.strength2': 'Fair',
  'passwordStrength.strength3': 'Strong',
  'passwordStrength.strength4': 'Very strong',
};

describe('PasswordStrengthComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        HostComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: strengthLabels, de: strengthLabels },
          translocoConfig: { availableLangs: ['en', 'de'], defaultLang: 'en' },
        }),
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  function meter(): HTMLElement | null {
    return fixture.nativeElement.querySelector('[data-cy="password-strength"]');
  }

  function warning(): HTMLElement | null {
    return fixture.nativeElement.querySelector(
      '[data-cy="password-strength-warning"]',
    );
  }

  async function type(password: string) {
    fixture.componentInstance.password.set(password);
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(meter()).not.toBeNull();
    });
  }

  it('shows nothing for an empty password', async () => {
    await fixture.whenStable();
    fixture.detectChanges();

    expect(meter()).toBeNull();
    expect(warning()).toBeNull();
  });

  it('rates a strong password as Very strong without a warning', async () => {
    await type('correct-Horse-battery-staple-91!');

    expect(meter().getAttribute('role')).toBe('meter');
    expect(meter().getAttribute('aria-valuenow')).toBe('4');
    expect(meter().getAttribute('aria-valuetext')).toBe('Very strong');
    expect(meter().textContent).toContain('Very strong');
    expect(warning()).toBeNull();
  });

  it('rates a common password as weak and shows the warning', async () => {
    await type('password1234');

    expect(meter().getAttribute('aria-valuenow')).toBe('1');
    expect(meter().textContent).toContain('Weak');
    expect(warning().textContent.trim()).not.toBe('');
  });

  it('lowers the rating when the password contains the user inputs', async () => {
    await type('Wolfgang.Brenner.Topo');
    expect(meter().getAttribute('aria-valuenow')).toBe('4');

    fixture.componentInstance.userInputs.set(['Wolfgang', 'Brenner']);
    fixture.detectChanges();

    expect(meter().getAttribute('aria-valuenow')).toBe('2');
    expect(warning()).not.toBeNull();
  });

  it('hides the meter again when the password is cleared', async () => {
    await type('password1234');

    fixture.componentInstance.password.set('');
    fixture.detectChanges();

    expect(meter()).toBeNull();
  });

  it('rescores with the dictionary of a new language', async () => {
    await type('wolfgangklettert');
    expect(meter().getAttribute('aria-valuenow')).toBe('4');

    TestBed.inject(TranslocoService).setActiveLang('de');

    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(meter().getAttribute('aria-valuenow')).toBe('2');
    });
  });
});
