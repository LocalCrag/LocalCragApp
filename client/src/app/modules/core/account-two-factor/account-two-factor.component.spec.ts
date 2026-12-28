import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Store } from '@ngrx/store';
import { of, throwError } from 'rxjs';
import { PasskeyService } from '../../../services/crud/passkey.service';
import { TwoFactorService } from '../../../services/crud/two-factor.service';
import { AccountTwoFactorComponent } from './account-two-factor.component';

describe('AccountTwoFactorComponent', () => {
  let twoFactor: {
    confirmEmail: ReturnType<typeof vi.fn>;
    disableTotp: ReturnType<typeof vi.fn>;
    disableEmail: ReturnType<typeof vi.fn>;
    startTotp: ReturnType<typeof vi.fn>;
  };

  function create(): AccountTwoFactorComponent {
    twoFactor = {
      confirmEmail: vi.fn(),
      disableTotp: vi.fn(),
      disableEmail: vi.fn(),
      startTotp: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: TwoFactorService, useValue: twoFactor },
        { provide: PasskeyService, useValue: {} },
        { provide: ChangeDetectorRef, useValue: { markForCheck: vi.fn() } },
        {
          provide: Store,
          useValue: { select: () => of(null), dispatch: vi.fn() },
        },
      ],
    });
    const component = TestBed.runInInjectionContext(
      () => new AccountTwoFactorComponent(),
    );
    component.emailSetup.set(true);
    component.emailCode.set('000000');
    return component;
  }

  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  it('leaves email setup when the server discarded the code', async () => {
    const component = create();
    twoFactor.confirmEmail.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: { message: 'TWO_FACTOR_SETUP_CODE_INVALIDATED' },
          }),
      ),
    );

    await component.confirmEmail();

    expect(component.emailSetup()).toBe(false);
    expect(component.emailCode()).toBe('');
    expect(component.busy()).toBe(false);
  });

  it('keeps email setup open after a wrong code', async () => {
    const component = create();
    twoFactor.confirmEmail.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: { message: 'TWO_FACTOR_CODE_INVALID' },
          }),
      ),
    );

    await component.confirmEmail();

    expect(component.emailSetup()).toBe(true);
    expect(component.emailCode()).toBe('000000');
    expect(component.busy()).toBe(false);
  });

  it('asks for a current code before turning the authenticator off', async () => {
    const component = create();
    component.totpEnabled.set(true);
    component.disablePassword = 'secret';

    await component.disable('totp');

    expect(component.disabling()).toBe('totp');
    expect(twoFactor.disableTotp).not.toHaveBeenCalled();
  });

  it('sends the password and the current code to turn the authenticator off', async () => {
    const component = create();
    component.totpEnabled.set(true);
    component.disablePassword = 'secret';
    component.disableCode.set(' 123456 ');
    twoFactor.disableTotp.mockReturnValue(of({ totpEnabled: false }));

    await component.disable('totp');

    expect(twoFactor.disableTotp).toHaveBeenCalledWith({
      password: 'secret',
      currentCode: '123456',
    });
    expect(component.disabling()).toBeNull();
    expect(component.disableCode()).toBe('');
  });

  it('sends the second-factor code to turn email codes off', async () => {
    const component = create();
    component.emailEnabled.set(true);
    component.disablePassword = 'secret';
    component.secondFactorCode.set('123456');
    twoFactor.disableEmail.mockReturnValue(
      of({ emailTwoFactorEnabled: false }),
    );

    await component.disable('email');

    expect(twoFactor.disableEmail).toHaveBeenCalledWith({
      password: 'secret',
      secondFactorCode: '123456',
    });
    expect(component.secondFactorCode()).toBe('');
  });

  it('sends the second-factor code to start authenticator setup and asks for a new one', async () => {
    const component = create();
    component.emailEnabled.set(true);
    component.setupPassword = 'secret';
    component.secondFactorCode.set('123456');
    twoFactor.startTotp.mockReturnValue(
      of({ secret: 'ABC', otpauthUri: '', qrCode: 'data:image/png;base64,' }),
    );

    await component.startTotp();

    expect(twoFactor.startTotp).toHaveBeenCalledWith({
      password: 'secret',
      stepUpCredential: null,
      secondFactorCode: '123456',
    });
    expect(component.totpSecret()).toBe('ABC');
    // The code is used up. Confirming the new authenticator needs another one.
    expect(component.secondFactorCode()).toBe('');
  });
});
