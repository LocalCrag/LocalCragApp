import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { User } from '../../../models/user';
import { selectCurrentUser } from '../../../ngrx/selectors/auth.selectors';
import { PasskeyService } from '../../../services/crud/passkey.service';
import { TwoFactorService } from '../../../services/crud/two-factor.service';
import {
  ConfirmDialogOptions,
  ConfirmDialogService,
} from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { AccountPasskeysComponent } from './account-passkeys.component';

describe('AccountPasskeysComponent', () => {
  const passkey = {
    id: 'passkey-1',
    name: 'Laptop',
    createdAt: '2026-01-01T00:00:00',
    lastUsedAt: null,
    backedUp: false,
  };

  async function render(user: Partial<User> = { hasPassword: true }) {
    const passkeyService = {
      list: vi.fn(() => of([passkey])),
      registerOptions: vi.fn(() =>
        throwError(
          () =>
            new HttpErrorResponse({
              status: 401,
              error: { message: 'TWO_FACTOR_CODE_INVALID' },
            }),
        ),
      ),
      delete: vi.fn(() => of(undefined)),
      removePassword: vi.fn(() => of({ hasPassword: false } as User)),
    };
    const confirmDialog = {
      open: vi.fn((options: ConfirmDialogOptions) => options.accept?.()),
    };
    await TestBed.configureTestingModule({
      imports: [
        AccountPasskeysComponent,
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
        { provide: PasskeyService, useValue: passkeyService },
        { provide: TwoFactorService, useValue: { sendStepUpCode: vi.fn() } },
        { provide: ConfirmDialogService, useValue: confirmDialog },
        { provide: HlmDialogService, useValue: { open: vi.fn() } },
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;

    const fixture = TestBed.createComponent(AccountPasskeysComponent);
    fixture.detectChanges();
    return { component: fixture.componentInstance, passkeyService };
  }

  it('asks for the password before it removes a passkey', async () => {
    const { component, passkeyService } = await render();

    component.confirmDelete(passkey);

    expect(passkeyService.delete).not.toHaveBeenCalled();
    expect(component.proving()).toEqual({ action: 'delete', passkey });

    component.proofPassword = 'secret';
    component.submitProof();
    await Promise.resolve();

    expect(passkeyService.delete).toHaveBeenCalledWith('passkey-1', {
      password: 'secret',
      secondFactorCode: '',
    });
  });

  it('sends the second-factor code with the password', async () => {
    const { component, passkeyService } = await render({
      hasPassword: true,
      totpEnabled: true,
    });

    component.confirmDelete(passkey);
    component.proofPassword = 'secret';
    component.proofCode.set('123456');
    component.submitProof();
    await Promise.resolve();

    expect(passkeyService.delete).toHaveBeenCalledWith('passkey-1', {
      password: 'secret',
      secondFactorCode: '123456',
    });
    expect(component.proofCode()).toBe('');
  });

  it('sends the code before the browser is asked for a new passkey', async () => {
    const { component, passkeyService } = await render({
      hasPassword: true,
      emailTwoFactorEnabled: true,
    });
    const store = TestBed.inject(MockStore);
    const dispatch = vi.spyOn(store, 'dispatch');

    await component.add();
    expect(component.proving()).toEqual({ action: 'add' });
    component.proofPassword = 'secret';
    component.proofCode.set('654321');
    await component.add();

    expect(passkeyService.registerOptions).toHaveBeenCalledWith(
      'secret',
      '654321',
    );
    // The refused code has its own notification. The form stays open.
    expect(dispatch).not.toHaveBeenCalled();
    expect(component.proving()).toEqual({ action: 'add' });
  });

  it('asks for the password before it removes the password', async () => {
    const { component, passkeyService } = await render();

    component.confirmRemovePassword();

    expect(passkeyService.removePassword).not.toHaveBeenCalled();
    expect(component.proving()).toEqual({ action: 'removePassword' });

    component.proofPassword = 'secret';
    component.submitProof();

    expect(passkeyService.removePassword).toHaveBeenCalledWith('secret', '');
    expect(component.proving()).toBeNull();
  });

  it('offers to load again when the passkeys could not be loaded', async () => {
    const { passkeyService } = await render();
    const fixture = TestBed.createComponent(AccountPasskeysComponent);
    const dispatch = vi.spyOn(TestBed.inject(MockStore), 'dispatch');
    const query = (selector: string) =>
      fixture.nativeElement.querySelector(selector) as HTMLElement | null;
    passkeyService.list.mockClear();
    passkeyService.list.mockReturnValueOnce(
      throwError(() => new Error('server error')),
    );
    // The test browser has no passkey support, which would hide the list.
    fixture.componentInstance.supported = true;
    fixture.detectChanges();

    expect(query('[data-cy="load-error"]')).not.toBeNull();
    // Nothing is known about the passkeys, so "no passkeys" is not said.
    expect(query('.passkey-empty')).toBeNull();
    expect(query('.passkey-card')).toBeNull();
    // The state on the page says it. No toast on top.
    expect(dispatch).not.toHaveBeenCalled();

    query('[data-cy="load-error-retry"]')!.click();
    fixture.detectChanges();

    expect(passkeyService.list).toHaveBeenCalledTimes(2);
    expect(query('[data-cy="load-error"]')).toBeNull();
    expect(query('.passkey-card')).not.toBeNull();
  });
});
