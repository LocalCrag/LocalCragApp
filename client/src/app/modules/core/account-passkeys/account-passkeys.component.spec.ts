import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { User } from '../../../models/user';
import { selectCurrentUser } from '../../../ngrx/selectors/auth.selectors';
import { PasskeyService } from '../../../services/crud/passkey.service';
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

  async function render() {
    const passkeyService = {
      list: vi.fn(() => of([passkey])),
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
          selectors: [
            { selector: selectCurrentUser, value: { hasPassword: true } },
          ],
        }),
        { provide: PasskeyService, useValue: passkeyService },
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
    });
  });

  it('asks for the password before it removes the password', async () => {
    const { component, passkeyService } = await render();

    component.confirmRemovePassword();

    expect(passkeyService.removePassword).not.toHaveBeenCalled();
    expect(component.proving()).toEqual({ action: 'removePassword' });

    component.proofPassword = 'secret';
    component.submitProof();

    expect(passkeyService.removePassword).toHaveBeenCalledWith('secret');
    expect(component.proving()).toBeNull();
  });
});
