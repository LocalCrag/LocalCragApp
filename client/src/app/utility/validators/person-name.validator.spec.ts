import { FormControl } from '@angular/forms';
import { personNameValidator } from './person-name.validator';

describe('personNameValidator', () => {
  const check = (value: string) =>
    personNameValidator()(new FormControl(value));

  it('accepts names', () => {
    for (const name of [
      'Ada',
      'Anne-Marie',
      "O'Brien",
      'O’Brien',
      'José García',
      'Martin Luther King Jr.',
      'J. R. R. Tolkien',
      'Łukasz',
      '山田',
      ' Ada ',
      '',
    ]) {
      expect(check(name)).toBeNull();
    }
  });

  it('rejects links, domains, digits and symbols', () => {
    for (const name of [
      'evil.com',
      'verify at https://example.com',
      'www.example.de',
      'a@b.co',
      'Ada2',
      'Ada_',
      '-Ada',
    ]) {
      expect(check(name)).toEqual({ personName: true });
    }
  });
});
