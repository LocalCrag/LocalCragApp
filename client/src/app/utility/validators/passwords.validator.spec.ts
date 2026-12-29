import { FormControl, FormGroup } from '@angular/forms';
import { passwordsValidator } from './passwords.validator';

describe('passwordsValidator', () => {
  function group(password: string | null, passwordConfirm: string | null) {
    return new FormGroup(
      {
        password: new FormControl(password),
        passwordConfirm: new FormControl(passwordConfirm),
      },
      { validators: passwordsValidator() },
    );
  }

  it('accepts matching passwords', () => {
    expect(group('secret-password', 'secret-password').errors).toBeNull();
  });

  it('accepts two empty fields', () => {
    expect(group('', '').errors).toBeNull();
  });

  it.each([
    ['different passwords', 'secret-password', 'secret-passw0rd'],
    ['a different case', 'Secret', 'secret'],
    ['an empty confirmation', 'secret-password', ''],
    ['trailing whitespace', 'secret-password', 'secret-password '],
  ])('rejects %s', (_name, password, confirm) => {
    expect(group(password, confirm).errors).toEqual({ passwordsMatch: true });
  });

  it('updates when the confirmation changes', () => {
    const form = group('secret-password', 'other');
    expect(form.errors).toEqual({ passwordsMatch: true });

    form.get('passwordConfirm').setValue('secret-password');

    expect(form.errors).toBeNull();
  });

  it('ignores groups without both fields', () => {
    const form = new FormGroup(
      { password: new FormControl('secret') },
      { validators: passwordsValidator() },
    );

    expect(form.errors).toBeNull();
  });
});
