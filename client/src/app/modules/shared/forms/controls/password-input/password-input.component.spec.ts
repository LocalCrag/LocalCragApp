import { ApplicationInitStatus, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { PasswordInputComponent } from './password-input.component';

@Component({
  imports: [ReactiveFormsModule, PasswordInputComponent],
  template: `<lc-password-input
    [formControl]="control"
    [placeholder]="placeholder()"
    autocomplete="new-password"
  />`,
})
class HostComponent {
  readonly control = new FormControl('initial');
  readonly placeholder = signal('Password');
}

describe('PasswordInputComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let control: FormControl<string>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        HostComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: {
            en: {
              'passwordInput.show': 'Show password',
              'passwordInput.hide': 'Hide password',
            },
          },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(HostComponent);
    control = fixture.componentInstance.control;
    fixture.detectChanges();
  });

  function input(): HTMLInputElement {
    return fixture.nativeElement.querySelector('input');
  }

  function toggle(): HTMLButtonElement {
    return fixture.nativeElement.querySelector('button');
  }

  it('shows the form value as a hidden password', () => {
    expect(input().value).toBe('initial');
    expect(input().type).toBe('password');
    expect(input().placeholder).toBe('Password');
    expect(input().getAttribute('autocomplete')).toBe('new-password');
  });

  it('writes typed text to the form control', () => {
    input().value = 'typed secret';
    input().dispatchEvent(new Event('input'));

    expect(control.value).toBe('typed secret');
    expect(control.dirty).toBe(true);
  });

  it('follows value changes from the form', () => {
    control.setValue('from form');
    fixture.detectChanges();
    expect(input().value).toBe('from form');

    control.setValue(null);
    fixture.detectChanges();
    expect(input().value).toBe('');
  });

  it('marks the control touched on blur', () => {
    expect(control.touched).toBe(false);

    input().dispatchEvent(new Event('blur'));

    expect(control.touched).toBe(true);
  });

  it('toggles the password visibility with an accessible button', () => {
    expect(toggle().getAttribute('aria-label')).toBe('Show password');
    expect(toggle().getAttribute('aria-pressed')).toBe('false');

    toggle().click();
    fixture.detectChanges();

    expect(input().type).toBe('text');
    expect(toggle().getAttribute('aria-label')).toBe('Hide password');
    expect(toggle().getAttribute('aria-pressed')).toBe('true');

    toggle().click();
    fixture.detectChanges();

    expect(input().type).toBe('password');
  });

  it('keeps the value when the visibility changes', () => {
    toggle().click();
    fixture.detectChanges();

    expect(input().value).toBe('initial');
    expect(control.value).toBe('initial');
  });

  it('keeps focus in the field when the toggle is pressed', () => {
    const mousedown = new MouseEvent('mousedown', { cancelable: true });

    toggle().dispatchEvent(mousedown);

    expect(mousedown.defaultPrevented).toBe(true);
  });

  it('disables the field with the form control', () => {
    control.disable();
    fixture.detectChanges();
    expect(input().disabled).toBe(true);

    control.enable();
    fixture.detectChanges();
    expect(input().disabled).toBe(false);
  });
});
