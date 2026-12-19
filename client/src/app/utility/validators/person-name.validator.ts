import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/**
 * Words of letters joined by spaces, hyphens or apostrophes. A period may only end
 * a word ("Jr."), so a domain such as "example.com" does not pass. Mirrors
 * server/src/util/person_names.py: names appear in mails and must not carry links.
 */
const PERSON_NAME = /^\p{L}+\.?(?:[ '’-]+\p{L}+\.?)*$/u;

export const personNameValidator =
  (): ValidatorFn =>
  (control: AbstractControl): ValidationErrors | null => {
    const value = (control.value ?? '').trim();
    if (!value) {
      return null;
    }
    return PERSON_NAME.test(value) ? null : { personName: true };
  };
