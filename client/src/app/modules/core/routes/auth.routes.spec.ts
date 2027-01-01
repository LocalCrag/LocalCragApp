import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { User } from '../../../models/user';
import { initialAuthState } from '../../../ngrx/reducers/auth.reducers';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { UsersService } from '../../../services/crud/users.service';
import { captureOneTimeTokenFromLocation } from '../../../utility/one-time-token-url';
import { authRoutes } from './auth.routes';

describe('authRoutes', () => {
  async function openMailLink(pathname: string, user: User | null) {
    const usersService = {
      changeEmail: vi.fn(() => of(undefined)),
      cancelEmailChange: vi.fn(() => of(undefined)),
    };
    await TestBed.configureTestingModule({
      imports: [
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideRouter(authRoutes),
        provideMockStore({
          initialState: {
            auth: { ...initialAuthState, user, authResolved: true },
          },
          selectors: [{ selector: selectInstanceName, value: 'LocalCrag' }],
        }),
        { provide: UsersService, useValue: usersService },
      ],
    }).compileComponents();

    // main.ts takes the token out of the address before the app starts.
    captureOneTimeTokenFromLocation(
      { pathname, hash: '#mail-token', search: '' },
      { replaceState: vi.fn(), state: null },
    );
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(pathname);
    return { usersService, url: TestBed.inject(Router).url };
  }

  it('confirms an email change for a logged-out visitor', async () => {
    const { usersService, url } = await openMailLink('/change-email', null);

    expect(url).toBe('/change-email');
    expect(usersService.changeEmail).toHaveBeenCalledWith('mail-token');
  });

  it('confirms an email change for a logged-in user', async () => {
    const { usersService, url } = await openMailLink(
      '/change-email',
      Object.assign(new User(), { id: 'user-1' }),
    );

    expect(url).toBe('/change-email');
    expect(usersService.changeEmail).toHaveBeenCalledWith('mail-token');
  });

  it('cancels an email change for a logged-out visitor', async () => {
    const { usersService, url } = await openMailLink(
      '/change-email/cancel',
      null,
    );

    expect(url).toBe('/change-email/cancel');
    expect(usersService.cancelEmailChange).toHaveBeenCalledWith('mail-token');
  });
});
