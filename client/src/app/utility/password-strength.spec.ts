import { FormControl } from '@angular/forms';
import {
  configurePasswordStrength,
  MIN_PASSWORD_LENGTH,
  MIN_PASSWORD_SCORE,
  passwordStrengthValidator,
  scorePassword,
} from './password-strength';

describe('password strength', () => {
  it('scores nothing before the dictionaries are loaded', () => {
    expect(scorePassword('correct-Horse-battery-staple-91!', [])).toBeNull();
  });

  it('requires at least 12 characters and a Strong score', () => {
    expect(MIN_PASSWORD_LENGTH).toBe(12);
    expect(MIN_PASSWORD_SCORE).toBe(3);
  });

  describe('scorePassword', () => {
    beforeAll(() => configurePasswordStrength('en'));

    it('scores nothing for an empty password', () => {
      expect(scorePassword('', [])).toBeNull();
    });

    it('rates a common password low and explains why', () => {
      const score = scorePassword('password1234', []);

      expect(score.score).toBeLessThan(MIN_PASSWORD_SCORE);
      expect(score.warning).not.toBe('');
    });

    it('rates a long random passphrase as strong without a warning', () => {
      expect(scorePassword('correct-Horse-battery-staple-91!', [])).toEqual({
        score: 4,
        warning: '',
      });
    });

    it('penalises passwords built from the user inputs', () => {
      const alone = scorePassword('Wolfgang.Brenner.Topo', []);
      const withInputs = scorePassword('Wolfgang.Brenner.Topo', [
        'Wolfgang',
        'Brenner',
      ]);

      expect(withInputs.score).toBeLessThan(alone.score);
      expect(withInputs.warning).not.toBe('');
    });

    it('ignores empty user inputs', () => {
      expect(
        scorePassword('correct-Horse-battery-staple-91!', [
          '',
          null,
          undefined,
        ]),
      ).toEqual({ score: 4, warning: '' });
    });
  });

  describe('configurePasswordStrength', () => {
    it('uses the dictionary of the active language', async () => {
      await configurePasswordStrength('en');
      const english = scorePassword('wolfgangklettert', []);
      await configurePasswordStrength('de');
      const german = scorePassword('wolfgangklettert', []);

      expect(german.score).toBeLessThan(english.score);
    });

    it('translates the warning', async () => {
      await configurePasswordStrength('de');

      expect(scorePassword('passwort1234', []).warning).toContain('Passw');
    });

    it.each(['nl', 'unknown'])(
      'falls back to English for %s',
      async (language) => {
        await configurePasswordStrength('en');
        const english = scorePassword('password1234', []);
        await configurePasswordStrength(language);

        expect(scorePassword('password1234', [])).toEqual(english);
      },
    );
  });

  describe('passwordStrengthValidator', () => {
    async function validate(value: unknown, userInputs: string[] = []) {
      const validator = passwordStrengthValidator(
        () => 'en',
        () => userInputs,
      );
      return validator(new FormControl(value));
    }

    it('leaves short and empty passwords to the length validators', async () => {
      expect(await validate('')).toBeNull();
      expect(await validate(null)).toBeNull();
      expect(await validate('password')).toBeNull();
    });

    it('rejects a weak password', async () => {
      expect(await validate('password1234')).toEqual({ weakPassword: true });
    });

    it('accepts a strong password', async () => {
      expect(await validate('correct-Horse-battery-staple-91!')).toBeNull();
    });

    it('rejects a password made of the user inputs', async () => {
      expect(await validate('Wolfgang.Brenner.Topo')).toBeNull();
      expect(
        await validate('Wolfgang.Brenner.Topo', ['Wolfgang', 'Brenner']),
      ).toEqual({ weakPassword: true });
    });

    it('defaults to no user inputs', async () => {
      const validator = passwordStrengthValidator(() => 'en');

      expect(
        await validator(new FormControl('correct-Horse-battery-staple-91!')),
      ).toBeNull();
    });
  });
});
