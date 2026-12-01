import { Component, Input } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HlmInputGroupInput } from '@spartan-ng/helm/input-group';
import { HlmTextarea } from '@spartan-ng/helm/textarea';
import { HlmIgnorePasswordManagers } from './hlm-ignore-password-managers';
import { HlmInput } from './hlm-input';

@Component({
  imports: [
    HlmInput,
    HlmTextarea,
    HlmInputGroupInput,
    HlmIgnorePasswordManagers,
  ],
  template: `
    <input id="plain" hlmInput />
    <input id="login" hlmInput autocomplete="username webauthn" />
    <input id="secret" hlmInput type="password" />
    <input
      id="revealed"
      hlmInputGroupInput
      type="text"
      autocomplete="current-password"
    />
    <input id="code" hlmIgnorePasswordManagers [autocomplete]="otp" />
    <input id="mail" hlmInput autocomplete="email" />
    <input id="org" hlmInput autocomplete="organization" />
    <textarea id="notes" hlmTextarea></textarea>
    <div id="editor" hlmIgnorePasswordManagers contenteditable="true"></div>
  `,
})
class HostComponent {
  @Input() otp = 'one-time-code';
}

describe('HlmIgnorePasswordManagers', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  function el(id: string): HTMLElement {
    return fixture.nativeElement.querySelector(`#${id}`);
  }

  function expectIgnored(id: string, autocomplete: string | null = 'off') {
    const node = el(id);
    expect(node.getAttribute('data-1p-ignore')).toBe('');
    expect(node.getAttribute('data-lpignore')).toBe('true');
    expect(node.getAttribute('data-bwignore')).toBe('true');
    expect(node.getAttribute('data-protonpass-ignore')).toBe('true');
    expect(node.getAttribute('data-np-ignore')).toBe('true');
    expect(node.getAttribute('data-form-type')).toBe('other');
    expect(node.getAttribute('autocomplete')).toBe(autocomplete);
  }

  function expectFillable(id: string, autocomplete: string | null) {
    const node = el(id);
    expect(node.hasAttribute('data-1p-ignore')).toBe(false);
    expect(node.hasAttribute('data-lpignore')).toBe(false);
    expect(node.hasAttribute('data-bwignore')).toBe(false);
    expect(node.hasAttribute('data-protonpass-ignore')).toBe(false);
    expect(node.hasAttribute('data-np-ignore')).toBe(false);
    expect(node.hasAttribute('data-form-type')).toBe(false);
    expect(node.getAttribute('autocomplete')).toBe(autocomplete);
  }

  it('ignores ordinary text inputs and textareas', () => {
    expectIgnored('plain');
    expectIgnored('notes');
  });

  it('ignores contenteditable editors without setting autocomplete', () => {
    expectIgnored('editor', null);
  });

  it('keeps a non-credential autocomplete value', () => {
    expectIgnored('org', 'organization');
  });

  it('leaves login, email, password, and one-time-code fields fillable', () => {
    expectFillable('login', 'username webauthn');
    expectFillable('secret', null);
    expectFillable('revealed', 'current-password');
    expectFillable('mail', 'email');
    expectFillable('code', 'one-time-code');
  });

  it('ignores a one-time-code field when autocomplete is turned off', async () => {
    fixture.componentRef.setInput('otp', 'off');
    fixture.detectChanges();
    await fixture.whenStable();
    expectIgnored('code');
  });
});
