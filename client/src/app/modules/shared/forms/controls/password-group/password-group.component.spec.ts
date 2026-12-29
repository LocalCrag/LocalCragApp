import {
  ApplicationInitStatus,
  Component,
  signal,
  ViewChild,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { By } from '@angular/platform-browser';
import { vi } from 'vitest';
import { FormDirective } from '../../form.directive';
import {
  PasswordGroupComponent,
  PasswordGroupValue,
} from './password-group.component';

@Component({
  imports: [ReactiveFormsModule, FormDirective, PasswordGroupComponent],
  template: `
    <form [formGroup]="form" lcForm>
      <lc-password-group
        formControlName="passwords"
        [submitted]="submitted()"
        [userInputs]="userInputs()"
        passwordPlaceholder="New password"
        confirmPlaceholder="Repeat password"
        passwordCy="password"
        confirmCy="confirm"
      />
    </form>
  `,
})
class HostComponent {
  @ViewChild(FormDirective) formDirective: FormDirective;
  readonly submitted = signal(false);
  readonly userInputs = signal<string[]>([]);
  readonly form = new FormGroup({
    passwords: new FormControl<PasswordGroupValue | null>(null),
  });
}

const strong = 'correct-Horse-battery-staple-91!';

describe('PasswordGroupComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        HostComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: {
            en: {
              'validation.required': 'Required',
              'validation.minLength': 'At least {{min}} characters',
              'validation.maxLength': 'At most {{max}} characters',
              'validation.weakPassword': 'Too easy to guess',
              'validation.passwordsDontMatch': "Passwords don't match",
            },
          },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
  });

  function field(cy: 'password' | 'confirm'): HTMLInputElement {
    return fixture.nativeElement.querySelector(`[data-cy="${cy}"] input`);
  }

  function type(cy: 'password' | 'confirm', value: string) {
    field(cy).value = value;
    field(cy).dispatchEvent(new Event('input'));
    field(cy).dispatchEvent(new Event('blur'));
    fixture.detectChanges();
  }

  function text(): string {
    return fixture.nativeElement.textContent;
  }

  /** Waits for the zxcvbn check, which loads its dictionaries lazily. */
  async function settle() {
    const inner = fixture.debugElement.query(
      By.directive(PasswordGroupComponent),
    ).componentInstance['form'] as FormGroup;
    await vi.waitFor(() => expect(inner.pending).toBe(false), {
      timeout: 5000,
    });
    fixture.detectChanges();
  }

  it('shows both fields with their placeholders', () => {
    expect(field('password').placeholder).toBe('New password');
    expect(field('confirm').placeholder).toBe('Repeat password');
    expect(field('password').autocomplete).toBe('new-password');
  });

  it('is invalid while empty', () => {
    expect(host.form.controls.passwords.errors).toEqual({
      passwordGroup: true,
    });
  });

  it('reports both passwords to the parent form', () => {
    type('password', 'first');
    type('confirm', 'second');

    expect(host.form.value.passwords).toEqual({
      password: 'first',
      passwordConfirm: 'second',
    });
    expect(host.form.controls.passwords.touched).toBe(true);
  });

  it('becomes valid for a strong password typed twice', async () => {
    type('password', strong);
    type('confirm', strong);
    await settle();

    expect(host.form.controls.passwords.errors).toBeNull();
    expect(host.form.valid).toBe(true);
  });

  it('rejects a weak password and explains why', async () => {
    type('password', 'password1234');
    type('confirm', 'password1234');
    await settle();

    expect(host.form.valid).toBe(false);
    expect(text()).toContain('Too easy to guess');
  });

  it('shows the minimum length for a short password', async () => {
    type('password', 'short');
    await settle();

    expect(host.form.valid).toBe(false);
    expect(text()).toContain('At least 12 characters');
    expect(text()).not.toContain('Too easy to guess');
  });

  it('rejects a password built from the user inputs', async () => {
    type('password', 'Wolfgang.Brenner.Topo');
    type('confirm', 'Wolfgang.Brenner.Topo');
    await settle();
    expect(host.form.valid).toBe(true);

    host.userInputs.set(['Wolfgang', 'Brenner']);
    fixture.detectChanges();
    await settle();

    expect(host.form.valid).toBe(false);
    expect(text()).toContain('Too easy to guess');
  });

  it('shows a mismatch only after submit', async () => {
    type('password', strong);
    type('confirm', `${strong}x`);
    await settle();

    expect(host.form.valid).toBe(false);
    expect(text()).not.toContain("Passwords don't match");

    host.submitted.set(true);
    fixture.detectChanges();

    expect(text()).toContain("Passwords don't match");
  });

  it('does not show a mismatch on submit before both fields were edited', () => {
    type('password', strong);
    host.submitted.set(true);
    fixture.detectChanges();

    expect(text()).not.toContain("Passwords don't match");
  });

  it('shows the required errors when the parent form is submitted empty', () => {
    expect(text()).not.toContain('Required');

    host.formDirective.markAsTouched();
    fixture.detectChanges();

    expect(text().match(/Required/g)).toHaveLength(2);
  });

  it('fills the fields from the parent without marking them changed', () => {
    host.form.controls.passwords.setValue({
      password: 'from-parent',
      passwordConfirm: 'from-parent',
    });
    fixture.detectChanges();

    expect(field('password').value).toBe('from-parent');
    expect(field('confirm').value).toBe('from-parent');
    expect(host.form.controls.passwords.dirty).toBe(false);
    expect(host.form.controls.passwords.touched).toBe(false);
  });

  it('clears the fields when the parent resets', () => {
    type('password', 'first');
    host.form.reset();
    fixture.detectChanges();

    expect(field('password').value).toBe('');
    expect(field('confirm').value).toBe('');
  });

  it('disables both fields with the parent control', () => {
    host.form.controls.passwords.disable();
    fixture.detectChanges();

    expect(field('password').disabled).toBe(true);
    expect(field('confirm').disabled).toBe(true);

    host.form.controls.passwords.enable();
    fixture.detectChanges();

    expect(field('password').disabled).toBe(false);
  });

  it('shows the strength meter for the new password', async () => {
    type('password', strong);

    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(
        fixture.nativeElement.querySelector('[data-cy="password-strength"]'),
      ).not.toBeNull();
    });
  });
});
