import { ApplicationInitStatus, ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { Observable, of, throwError } from 'rxjs';
import { AccountSettings } from '../../../models/account-settings';
import { selectCurrentUser } from '../../../ngrx/selectors/auth.selectors';
import { AccountService } from '../../../services/crud/account.service';
import { AccountSettingsFormComponent } from './account-settings-form.component';

describe('AccountSettingsFormComponent: first load', () => {
  beforeEach(() => {
    // The test browser has none, and controls of the form observe their size.
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function render(getAccountSettings: () => Observable<AccountSettings>) {
    const accountService = {
      getAccountSettings: vi.fn(getAccountSettings),
      updateAccountSettings: vi.fn(),
    };
    const errorHandler = { handleError: vi.fn() };
    await TestBed.configureTestingModule({
      imports: [
        AccountSettingsFormComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({
          initialState: { auth: {}, instanceSettings: {} },
          selectors: [{ selector: selectCurrentUser, value: null }],
        }),
        { provide: ActivatedRoute, useValue: { snapshot: { fragment: null } } },
        { provide: AccountService, useValue: accountService },
        { provide: ErrorHandler, useValue: errorHandler },
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;

    const fixture = TestBed.createComponent(AccountSettingsFormComponent);
    fixture.detectChanges();
    const query = (selector: string) =>
      fixture.nativeElement.querySelector(selector) as HTMLElement | null;
    return { fixture, accountService, errorHandler, query };
  }

  it('offers to load again when the settings could not be loaded', async () => {
    const serverError = { status: 500 };
    let fail = true;
    const settings = new AccountSettings();
    settings.colorScheme = 'dark';
    const { fixture, accountService, errorHandler, query } = await render(() =>
      fail ? throwError(() => serverError) : of(settings),
    );

    expect(query('[data-cy="load-error"]')).not.toBeNull();
    // Not the form with all its controls disabled.
    expect(query('form')).toBeNull();
    expect(errorHandler.handleError).toHaveBeenCalledWith(serverError);

    fail = false;
    query('[data-cy="load-error-retry"]')!.click();
    fixture.detectChanges();

    expect(accountService.getAccountSettings).toHaveBeenCalledTimes(2);
    expect(query('[data-cy="load-error"]')).toBeNull();
    expect(query('form')).not.toBeNull();
    expect(fixture.componentInstance.accountSettingsForm.enabled).toBe(true);
    expect(
      fixture.componentInstance.accountSettingsForm.get('colorScheme').value,
    ).toBe('dark');
    // Rendering the form raised no further error.
    expect(errorHandler.handleError).toHaveBeenCalledTimes(1);
  });

  it('does not report an ended session as an error', async () => {
    const { errorHandler, query } = await render(() =>
      throwError(() => ({ status: 401 })),
    );

    expect(query('[data-cy="load-error"]')).not.toBeNull();
    expect(errorHandler.handleError).not.toHaveBeenCalled();
  });
});
