import { isPlatformBrowser } from '@angular/common';
import {
  afterEveryRender,
  Directive,
  ElementRef,
  inject,
  PLATFORM_ID,
} from '@angular/core';

/**
 * Autocomplete tokens that belong to a login, password, email, or one-time
 * code field. Everything else is treated as an ordinary field.
 */
const CREDENTIAL_AUTOCOMPLETE =
  /\b(username|current-password|new-password|one-time-code|webauthn|email)\b/i;

/**
 * Password managers open on focus for almost any text field unless the field
 * is marked as something they should fill or explicitly ignored.
 */
export function allowsPasswordManager(el: HTMLElement): boolean {
  const autocomplete = el.getAttribute('autocomplete') ?? '';
  if (CREDENTIAL_AUTOCOMPLETE.test(autocomplete)) {
    return true;
  }
  return el instanceof HTMLInputElement && el.type === 'password';
}

@Directive({
  selector: '[hlmIgnorePasswordManagers]',
})
export class HlmIgnorePasswordManagers {
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) {
      return;
    }
    // Run after bindings so a credential autocomplete value is already on the
    // element. Host bindings would read the previous value for one cycle.
    afterEveryRender(() => this.sync());
  }

  private sync(): void {
    const element = this.el.nativeElement;
    if (
      this.isTextEntry(element) &&
      !element.hasAttribute('autocomplete') &&
      !allowsPasswordManager(element)
    ) {
      element.setAttribute('autocomplete', 'off');
    }

    const ignored = !allowsPasswordManager(element);
    this.setAttr(element, 'data-1p-ignore', ignored ? '' : null);
    this.setAttr(element, 'data-lpignore', ignored ? 'true' : null);
    this.setAttr(element, 'data-bwignore', ignored ? 'true' : null);
    this.setAttr(element, 'data-protonpass-ignore', ignored ? 'true' : null);
    this.setAttr(element, 'data-np-ignore', ignored ? 'true' : null);
    this.setAttr(element, 'data-form-type', ignored ? 'other' : null);
  }

  private setAttr(
    element: HTMLElement,
    name: string,
    value: string | null,
  ): void {
    if (value === null) {
      element.removeAttribute(name);
    } else {
      element.setAttribute(name, value);
    }
  }

  private isTextEntry(element: HTMLElement): boolean {
    return (
      element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement
    );
  }
}
