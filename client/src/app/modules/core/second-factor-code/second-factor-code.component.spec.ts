import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { User } from '../../../models/user';
import { selectCurrentUser } from '../../../ngrx/selectors/auth.selectors';
import { TwoFactorService } from '../../../services/crud/two-factor.service';
import {
  SecondFactorCodeComponent,
  secondFactorCodeRequired,
} from './second-factor-code.component';

describe('SecondFactorCodeComponent', () => {
  async function render(user: Partial<User>) {
    const twoFactor = { sendStepUpCode: vi.fn(() => of({ message: '' })) };
    await TestBed.configureTestingModule({
      imports: [
        SecondFactorCodeComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({
          selectors: [{ selector: selectCurrentUser, value: user }],
        }),
        { provide: TwoFactorService, useValue: twoFactor },
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    const fixture = TestBed.createComponent(SecondFactorCodeComponent);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    return {
      component: fixture.componentInstance,
      fixture,
      twoFactor,
      field: () =>
        element.querySelector<HTMLInputElement>(
          '[data-cy="second-factor-code"]',
        ),
      sendButton: () =>
        element.querySelector<HTMLButtonElement>(
          '[data-cy="second-factor-code-send"]',
        ),
    };
  }

  it('is required with a password and a second factor only', () => {
    expect(secondFactorCodeRequired(null)).toBe(false);
    expect(secondFactorCodeRequired({ hasPassword: true } as User)).toBe(false);
    expect(
      secondFactorCodeRequired({
        hasPassword: true,
        totpEnabled: true,
      } as User),
    ).toBe(true);
    expect(
      secondFactorCodeRequired({
        hasPassword: true,
        emailTwoFactorEnabled: true,
      } as User),
    ).toBe(true);
    expect(
      secondFactorCodeRequired({
        hasPassword: false,
        totpEnabled: true,
      } as User),
    ).toBe(false);
  });

  it('renders nothing without a second factor', async () => {
    const { field, sendButton } = await render({ hasPassword: true });

    expect(field()).toBeNull();
    expect(sendButton()).toBeNull();
  });

  it('shows the code field without a send button for an authenticator', async () => {
    const { component, field, sendButton } = await render({
      hasPassword: true,
      totpEnabled: true,
    });

    expect(sendButton()).toBeNull();
    field().value = '123456';
    field().dispatchEvent(new Event('input'));
    expect(component.code()).toBe('123456');
  });

  it('mails a code on request with email codes', async () => {
    const { component, fixture, twoFactor, sendButton } = await render({
      hasPassword: true,
      emailTwoFactorEnabled: true,
    });
    const dispatch = vi.spyOn(TestBed.inject(MockStore), 'dispatch');
    component.code.set('111111');

    sendButton().click();
    fixture.detectChanges();

    expect(twoFactor.sendStepUpCode).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(component.code()).toBe('');
    expect(component.sending()).toBe(false);
  });

  it('can send again after a failed request', async () => {
    const { component, twoFactor, sendButton } = await render({
      hasPassword: true,
      totpEnabled: true,
      emailTwoFactorEnabled: true,
    });
    twoFactor.sendStepUpCode.mockReturnValue(
      throwError(() => new Error('limit')),
    );

    sendButton().click();

    expect(component.sending()).toBe(false);
    expect(component.hint()).toBe('both');
  });
});
