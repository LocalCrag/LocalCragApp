import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { Observable, of, throwError } from 'rxjs';
import { selectTwoFactorChallenge } from '../../../ngrx/selectors/auth.selectors';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { AuthCrudService } from '../../../services/crud/auth-crud.service';
import { PasskeyService } from '../../../services/crud/passkey.service';
import { ActivateAccountComponent } from './activate-account.component';

describe('ActivateAccountComponent', () => {
  async function render(
    activationDetails: () => Observable<{ hasPassword: boolean }>,
  ) {
    const authCrud = { activationDetails: vi.fn(activationDetails) };
    await TestBed.configureTestingModule({
      imports: [
        ActivateAccountComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({
          selectors: [
            { selector: selectTwoFactorChallenge, value: null },
            { selector: selectInstanceName, value: 'Instance' },
          ],
        }),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap({}), fragment: 'hash' },
          },
        },
        { provide: Router, useValue: { navigate: vi.fn() } },
        { provide: AuthCrudService, useValue: authCrud },
        { provide: PasskeyService, useValue: {} },
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;

    const fixture = TestBed.createComponent(ActivateAccountComponent);
    fixture.detectChanges();
    const query = (selector: string) =>
      fixture.nativeElement.querySelector(selector) as HTMLElement | null;
    return { fixture, authCrud, query };
  }

  it('offers to check the link again when the check failed on the server', async () => {
    let fail = true;
    const { fixture, authCrud, query } = await render(() =>
      fail ? throwError(() => ({ status: 500 })) : of({ hasPassword: true }),
    );

    expect(authCrud.activationDetails).toHaveBeenCalledWith('hash');
    expect(query('[data-cy="load-error"]')).not.toBeNull();
    // Nothing is known about the link, so it is not called invalid.
    expect(query('[data-cy="activate-account-error"]')).toBeNull();
    expect(query('[data-cy="activate-account-prompt"]')).toBeNull();
    expect(query('hlm-spinner')).toBeNull();

    fail = false;
    query('[data-cy="load-error-retry"]')!.click();
    fixture.detectChanges();

    expect(authCrud.activationDetails).toHaveBeenCalledTimes(2);
    expect(query('[data-cy="load-error"]')).toBeNull();
    expect(query('[data-cy="activate-account-prompt"]')).not.toBeNull();
  });

  it('offers to check the link again after a network error', async () => {
    const { query } = await render(() => throwError(() => ({ status: 0 })));

    expect(query('[data-cy="load-error"]')).not.toBeNull();
    expect(query('[data-cy="activate-account-error"]')).toBeNull();
  });

  it('calls the link invalid when the server refuses it', async () => {
    const { query } = await render(() => throwError(() => ({ status: 401 })));

    expect(query('[data-cy="activate-account-error"]')).not.toBeNull();
    expect(query('[data-cy="load-error"]')).toBeNull();
    expect(query('[data-cy="activate-account-prompt"]')).toBeNull();
  });
});
