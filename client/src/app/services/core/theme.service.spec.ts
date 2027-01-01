import { TestBed } from '@angular/core/testing';
import { provideMockActions } from '@ngrx/effects/testing';
import { Action } from '@ngrx/store';
import { Subject } from 'rxjs';
import {
  cleanupCredentials,
  newAuthCredentials,
} from '../../ngrx/actions/auth.actions';
import { ThemeService } from './theme.service';

const KEY = 'preferredColorScheme';

describe('ThemeService', () => {
  let actions$: Subject<Action>;
  let systemDark: boolean;
  let changeListener: (() => void) | null;
  let originalMatchMedia: typeof window.matchMedia;

  const isDarkClass = () =>
    document.documentElement.classList.contains('lc-dark');

  function create(): ThemeService {
    actions$ = new Subject<Action>();
    TestBed.configureTestingModule({
      providers: [provideMockActions(() => actions$)],
    });
    return TestBed.inject(ThemeService);
  }

  beforeEach(() => {
    localStorage.removeItem(KEY);
    systemDark = false;
    changeListener = null;
    originalMatchMedia = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      media: query,
      get matches() {
        return systemDark;
      },
      addEventListener: (_: string, listener: () => void) =>
        (changeListener = listener),
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
  });

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    localStorage.removeItem(KEY);
    document.documentElement.classList.remove('lc-dark');
  });

  it('follows the system scheme by default', () => {
    systemDark = true;
    const service = create();
    service.init();
    expect(service.colorScheme()).toBe('system');
    expect(service.isDarkMode()).toBe(true);
    expect(isDarkClass()).toBe(true);
  });

  it('reacts to system changes while on system', () => {
    const service = create();
    service.init();
    expect(isDarkClass()).toBe(false);
    systemDark = true;
    changeListener!();
    expect(isDarkClass()).toBe(true);
  });

  it('updates isDarkMode when the system scheme changes', () => {
    const service = create();
    service.init();
    expect(service.isDarkMode()).toBe(false);
    systemDark = true;
    changeListener!();
    expect(service.isDarkMode()).toBe(true);
    // The first toggle after the switch has to leave dark mode.
    service.toggleGuestColorScheme();
    expect(service.colorScheme()).toBe('light');
    expect(isDarkClass()).toBe(false);
  });

  it('knows the current system scheme after leaving an explicit scheme', () => {
    const service = create();
    service.init();
    service.applyColorScheme('light');
    systemDark = true;
    changeListener!();
    expect(service.isDarkMode()).toBe(false);
    service.applyColorScheme('system');
    expect(service.isDarkMode()).toBe(true);
    expect(isDarkClass()).toBe(true);
  });

  it('ignores system changes with an explicit scheme', () => {
    const service = create();
    service.init();
    service.applyColorScheme('light');
    systemDark = true;
    changeListener!();
    expect(isDarkClass()).toBe(false);
  });

  it('restores a saved guest scheme', () => {
    localStorage.setItem(KEY, 'dark');
    const service = create();
    service.init();
    expect(service.colorScheme()).toBe('dark');
    expect(isDarkClass()).toBe(true);
  });

  it('ignores an invalid saved scheme', () => {
    localStorage.setItem(KEY, 'purple');
    const service = create();
    service.init();
    expect(service.colorScheme()).toBe('system');
  });

  it('normalizes unknown schemes to system', () => {
    const service = create();
    service.applyColorScheme('sepia' as never);
    expect(service.colorScheme()).toBe('system');
  });

  it('toggles and persists the guest scheme', () => {
    const service = create();
    service.init();
    service.toggleGuestColorScheme();
    expect(service.colorScheme()).toBe('dark');
    expect(localStorage.getItem(KEY)).toBe('dark');
    service.toggleGuestColorScheme();
    expect(service.colorScheme()).toBe('light');
    expect(localStorage.getItem(KEY)).toBe('light');
  });

  it('uses the account scheme on login and the guest scheme on logout', () => {
    localStorage.setItem(KEY, 'light');
    const service = create();
    service.init();
    actions$.next(
      newAuthCredentials({
        loginResponse: { user: { accountColorScheme: 'dark' } },
      } as never),
    );
    expect(service.colorScheme()).toBe('dark');
    actions$.next(cleanupCredentials({ navigateToLogin: false }));
    expect(service.colorScheme()).toBe('light');
  });

  it('falls back to system on logout without a guest scheme', () => {
    const service = create();
    service.init();
    service.applyColorScheme('dark');
    actions$.next(cleanupCredentials({ navigateToLogin: false }));
    expect(service.colorScheme()).toBe('system');
  });
});
