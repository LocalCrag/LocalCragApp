import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { provideMockActions } from '@ngrx/effects/testing';
import { Action } from '@ngrx/store';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { Observable, of, ReplaySubject, Subject, throwError } from 'rxjs';
import { vi } from 'vitest';
import { LoginResponse } from '../../models/login-response';
import { TwoFactorChallenge } from '../../models/two-factor-challenge';
import { User } from '../../models/user';
import { AuthCrudService } from '../../services/crud/auth-crud.service';
import * as AuthActions from '../actions/auth.actions';
import { toastNotification } from '../actions/notifications.actions';
import { selectCurrentUser } from '../selectors/auth.selectors';
import { AuthEffects } from './auth.effects';

function loginResponse(): LoginResponse {
  const response = new LoginResponse();
  response.message = 'LOGIN_SUCCESS';
  response.user = Object.assign(new User(), { id: 'user-1' });
  return response;
}

const challenge: TwoFactorChallenge = {
  message: 'LOGIN_TWO_FACTOR_REQUIRED',
  challengeToken: 'challenge-token',
  totpEnabled: true,
  emailTwoFactorEnabled: false,
  emailSent: false,
};

describe('AuthEffects', () => {
  let actions$: ReplaySubject<Action>;
  let effects: AuthEffects;
  let authCrud: {
    login: ReturnType<typeof vi.fn>;
    logout: ReturnType<typeof vi.fn>;
    getMe: ReturnType<typeof vi.fn>;
    forgotPassword: ReturnType<typeof vi.fn>;
    resetPassword: ReturnType<typeof vi.fn>;
  };
  let router: { navigate: ReturnType<typeof vi.fn>; url: string };
  let dispatch: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    actions$ = new ReplaySubject<Action>(1);
    authCrud = {
      login: vi.fn(),
      logout: vi.fn(),
      getMe: vi.fn(),
      forgotPassword: vi.fn(),
      resetPassword: vi.fn(),
    };
    router = { navigate: vi.fn(), url: '/' };
    TestBed.configureTestingModule({
      providers: [
        AuthEffects,
        provideMockActions(() => actions$),
        provideMockStore(),
        { provide: AuthCrudService, useValue: authCrud },
        { provide: Router, useValue: router },
      ],
    });
    effects = TestBed.inject(AuthEffects);
    dispatch = vi.spyOn(TestBed.inject(MockStore), 'dispatch');
  });

  afterEach(() => localStorage.removeItem('LocalCragAuth'));

  function collect(effect: Observable<unknown>): unknown[] {
    const emitted: unknown[] = [];
    effect.subscribe((value) => emitted.push(value));
    return emitted;
  }

  describe('login', () => {
    it('reports success for a full login response', () => {
      const response = loginResponse();
      authCrud.login.mockReturnValue(of(response));
      actions$.next(AuthActions.login({ email: 'a@b.c', password: 'pw' }));

      expect(collect(effects.onLogin)).toEqual([
        AuthActions.loginSuccess({ loginResponse: response }),
      ]);
      expect(authCrud.login).toHaveBeenCalledWith('a@b.c', 'pw');
    });

    it('asks for a second factor when the server returns a challenge', () => {
      authCrud.login.mockReturnValue(of(challenge));
      actions$.next(AuthActions.login({ email: 'a@b.c', password: 'pw' }));

      expect(collect(effects.onLogin)).toEqual([
        AuthActions.loginTwoFactorRequired({ challenge }),
      ]);
    });

    it.each([
      ['a wrong password', { error: { message: 'LOGIN_ERROR' } }, false],
      ['a network failure', new Error('offline'), false],
      [
        'an unactivated account',
        { error: { message: 'USER_NOT_ACTIVATED' } },
        true,
      ],
      ['rate limiting', { error: { message: 'TOO_MANY_REQUESTS' } }, true],
    ])('reports %s as a login error', (_name, error, silent) => {
      authCrud.login.mockReturnValue(throwError(() => error));
      actions$.next(AuthActions.login({ email: 'a@b.c', password: 'pw' }));

      expect(collect(effects.onLogin)).toEqual([
        AuthActions.loginError({ silent }),
      ]);
    });

    it('keeps handling logins after one failed', () => {
      const emitted = collect(effects.onLogin);
      authCrud.login.mockReturnValueOnce(throwError(() => new Error('x')));
      actions$.next(AuthActions.login({ email: 'a@b.c', password: 'pw' }));
      const response = loginResponse();
      authCrud.login.mockReturnValueOnce(of(response));
      actions$.next(AuthActions.login({ email: 'a@b.c', password: 'pw' }));

      expect(emitted).toEqual([
        AuthActions.loginError({ silent: false }),
        AuthActions.loginSuccess({ loginResponse: response }),
      ]);
    });

    it('toasts a login error unless it is silent', () => {
      collect(effects.onLoginError);

      actions$.next(AuthActions.loginError({ silent: true }));
      expect(dispatch).not.toHaveBeenCalled();

      actions$.next(AuthActions.loginError({ silent: false }));
      expect(dispatch).toHaveBeenCalledWith(toastNotification('LOGIN_ERROR'));
    });

    it('navigates home and stores credentials after login success', () => {
      const response = loginResponse();
      actions$.next(AuthActions.loginSuccess({ loginResponse: response }));

      expect(collect(effects.onLoginSuccess)).toEqual([
        AuthActions.newAuthCredentials({
          loginResponse: response,
          fromAutoLogin: false,
          initialCredentials: true,
        }),
      ]);
      expect(router.navigate).toHaveBeenCalledWith(['']);
      expect(dispatch).toHaveBeenCalledWith(toastNotification('LOGIN_SUCCESS'));
    });
  });

  describe('auto login', () => {
    it('restores the session from /me', () => {
      const response = loginResponse();
      authCrud.getMe.mockReturnValue(of(response));
      actions$.next(AuthActions.tryAutoLogin());

      expect(collect(effects.onTryAutoLogin)).toEqual([
        AuthActions.newAuthCredentials({
          loginResponse: response,
          fromAutoLogin: true,
          initialCredentials: true,
        }),
      ]);
    });

    it('reports a failed restore so guards stop waiting', () => {
      authCrud.getMe.mockReturnValue(throwError(() => ({ status: 401 })));
      actions$.next(AuthActions.tryAutoLogin());

      expect(collect(effects.onTryAutoLogin)).toEqual([
        AuthActions.autoLoginFailed(),
      ]);
    });

    it('leaves the login page after a restored session', () => {
      router.url = '/login';
      collect(effects.onNewAuthCredentials);
      actions$.next(
        AuthActions.newAuthCredentials({
          loginResponse: loginResponse(),
          fromAutoLogin: true,
          initialCredentials: true,
        }),
      );

      expect(router.navigate).toHaveBeenCalledWith(['']);
    });

    it.each([
      ['a restored session on another page', '/topo', true],
      ['an interactive login on the login page', '/login', false],
    ])('does not navigate for %s', (_name, url, fromAutoLogin) => {
      router.url = url;
      collect(effects.onNewAuthCredentials);
      actions$.next(
        AuthActions.newAuthCredentials({
          loginResponse: loginResponse(),
          fromAutoLogin,
          initialCredentials: true,
        }),
      );

      expect(router.navigate).not.toHaveBeenCalled();
    });
  });

  describe('logout', () => {
    it('reports success and keeps the logout flags', () => {
      authCrud.logout.mockReturnValue(of({ message: 'ok' }));
      actions$.next(AuthActions.logout({ isAutoLogout: true, silent: false }));

      expect(collect(effects.onLogout)).toEqual([
        AuthActions.logoutSuccess({ isAutoLogout: true, silent: false }),
      ]);
    });

    it('reports an error when the request fails', () => {
      authCrud.logout.mockReturnValue(throwError(() => new Error('offline')));
      actions$.next(AuthActions.logout({ isAutoLogout: false, silent: true }));

      expect(collect(effects.onLogout)).toEqual([
        AuthActions.logoutError({ isAutoLogout: false, silent: true }),
      ]);
    });

    const outcomes = [
      ['logoutSuccess', AuthActions.logoutSuccess, 'onLogoutSuccess'],
      ['logoutError', AuthActions.logoutError, 'onLogoutError'],
    ] as const;

    describe.each(outcomes)('%s', (_name, creator, effectName) => {
      it.each([
        [false, 'LOGOUT_SUCCESS'],
        [true, 'AUTO_LOGOUT_SUCCESS'],
      ] as const)(
        'toasts and goes to login (auto logout: %s)',
        (isAutoLogout, toast) => {
          actions$.next(creator({ isAutoLogout, silent: false }));

          expect(collect(effects[effectName])).toEqual([
            AuthActions.cleanupCredentials({ navigateToLogin: true }),
          ]);
          expect(dispatch).toHaveBeenCalledWith(toastNotification(toast));
        },
      );

      it('stays quiet and in place for a silent logout', () => {
        actions$.next(creator({ isAutoLogout: true, silent: true }));

        expect(collect(effects[effectName])).toEqual([
          AuthActions.cleanupCredentials({ navigateToLogin: false }),
        ]);
        expect(dispatch).not.toHaveBeenCalled();
      });
    });

    it('removes legacy credentials and navigates to login', () => {
      localStorage.setItem('LocalCragAuth', '{"token":"old"}');
      collect(effects.onCleanupCredentials);
      actions$.next(AuthActions.cleanupCredentials({ navigateToLogin: true }));

      expect(localStorage.getItem('LocalCragAuth')).toBeNull();
      expect(router.navigate).toHaveBeenCalledWith(['login']);
    });

    it('does not navigate when cleanup should stay in place', () => {
      collect(effects.onCleanupCredentials);
      actions$.next(AuthActions.cleanupCredentials({ navigateToLogin: false }));

      expect(router.navigate).not.toHaveBeenCalled();
    });
  });

  describe('unauthorized response', () => {
    const user = Object.assign(new User(), { id: 'user-1' });

    function loggedInAs(currentUser: User | null) {
      TestBed.inject(MockStore).overrideSelector(
        selectCurrentUser,
        currentUser,
      );
    }

    it('clears the auth state when the session is gone', () => {
      loggedInAs(user);
      authCrud.getMe.mockReturnValue(throwError(() => ({ status: 401 })));
      actions$.next(AuthActions.unauthorizedResponse());

      expect(collect(effects.onUnauthorizedResponse)).toEqual([
        AuthActions.cleanupCredentials({ navigateToLogin: true }),
      ]);
      expect(dispatch).toHaveBeenCalledWith(
        toastNotification('AUTO_LOGOUT_SUCCESS'),
      );
    });

    it('keeps the user logged in when only a permission was missing', () => {
      loggedInAs(user);
      authCrud.getMe.mockReturnValue(of(loginResponse()));
      actions$.next(AuthActions.unauthorizedResponse());

      expect(collect(effects.onUnauthorizedResponse)).toEqual([]);
      expect(dispatch).not.toHaveBeenCalled();
    });

    it('keeps the user logged in when the session lookup fails otherwise', () => {
      loggedInAs(user);
      authCrud.getMe.mockReturnValue(throwError(() => ({ status: 0 })));
      actions$.next(AuthActions.unauthorizedResponse());

      expect(collect(effects.onUnauthorizedResponse)).toEqual([]);
      expect(dispatch).not.toHaveBeenCalled();
    });

    it('does not look up the session for a logged-out visitor', () => {
      loggedInAs(null);
      actions$.next(AuthActions.unauthorizedResponse());

      expect(collect(effects.onUnauthorizedResponse)).toEqual([]);
      expect(authCrud.getMe).not.toHaveBeenCalled();
    });

    it('looks up the session once for several failing requests', () => {
      loggedInAs(user);
      const pending = new Subject<LoginResponse>();
      authCrud.getMe.mockReturnValue(pending);
      const emitted = collect(effects.onUnauthorizedResponse);

      actions$.next(AuthActions.unauthorizedResponse());
      actions$.next(AuthActions.unauthorizedResponse());
      pending.error({ status: 401 });

      expect(authCrud.getMe).toHaveBeenCalledTimes(1);
      expect(emitted).toEqual([
        AuthActions.cleanupCredentials({ navigateToLogin: true }),
      ]);
    });
  });

  describe('forgot password', () => {
    it('reports success and opens the mailbox page', () => {
      authCrud.forgotPassword.mockReturnValue(of({ message: 'ok' }));
      actions$.next(AuthActions.forgotPassword({ email: 'a@b.c' }));

      expect(collect(effects.onForgotPassword)).toEqual([
        AuthActions.forgotPasswordSuccess(),
      ]);
      expect(authCrud.forgotPassword).toHaveBeenCalledWith('a@b.c');

      actions$.next(AuthActions.forgotPasswordSuccess());
      collect(effects.onForgotPasswordSuccess);
      expect(router.navigate).toHaveBeenCalledWith([
        '/',
        'forgot-password-check-mailbox',
      ]);
      expect(dispatch).toHaveBeenCalledWith(
        toastNotification('FORGOT_PASSWORD_SUCCESS'),
      );
    });

    it('tells an unactivated user why it failed', () => {
      authCrud.forgotPassword.mockReturnValue(
        throwError(() => 'USER_NOT_ACTIVATED'),
      );
      actions$.next(AuthActions.forgotPassword({ email: 'a@b.c' }));

      expect(collect(effects.onForgotPassword)).toEqual([
        AuthActions.forgotPasswordError(),
      ]);
      expect(dispatch).toHaveBeenCalledWith(
        toastNotification('USER_NOT_ACTIVATED'),
      );
    });

    it('reports other failures without a toast', () => {
      authCrud.forgotPassword.mockReturnValue(throwError(() => 'OTHER'));
      actions$.next(AuthActions.forgotPassword({ email: 'a@b.c' }));

      expect(collect(effects.onForgotPassword)).toEqual([
        AuthActions.forgotPasswordError(),
      ]);
      expect(dispatch).not.toHaveBeenCalled();
    });
  });

  describe('reset password', () => {
    it('logs the user in and reports success', () => {
      const response = loginResponse();
      authCrud.resetPassword.mockReturnValue(of(response));
      actions$.next(
        AuthActions.resetPassword({
          resetPasswordHash: 'hash',
          password: 'pw',
        }),
      );

      expect(collect(effects.onResetPassword)).toEqual([
        AuthActions.resetPasswordSuccess(),
      ]);
      expect(authCrud.resetPassword).toHaveBeenCalledWith('pw', 'hash');
      expect(dispatch).toHaveBeenCalledWith(
        AuthActions.newAuthCredentials({
          loginResponse: response,
          fromAutoLogin: false,
          initialCredentials: true,
        }),
      );
    });

    it('asks for a second factor without logging in', () => {
      authCrud.resetPassword.mockReturnValue(of(challenge));
      actions$.next(
        AuthActions.resetPassword({
          resetPasswordHash: 'hash',
          password: 'pw',
        }),
      );

      expect(collect(effects.onResetPassword)).toEqual([
        AuthActions.loginTwoFactorRequired({ challenge }),
      ]);
      expect(dispatch).not.toHaveBeenCalled();
    });

    it('reports an error and tells an unactivated user why', () => {
      authCrud.resetPassword.mockReturnValue(
        throwError(() => 'USER_NOT_ACTIVATED'),
      );
      actions$.next(
        AuthActions.resetPassword({
          resetPasswordHash: 'hash',
          password: 'pw',
        }),
      );

      expect(collect(effects.onResetPassword)).toEqual([
        AuthActions.resetPasswordError(),
      ]);
      expect(dispatch).toHaveBeenCalledWith(
        toastNotification('USER_NOT_ACTIVATED'),
      );
    });

    it('navigates home with a toast after success', () => {
      collect(effects.onResetPasswordSuccess);
      actions$.next(AuthActions.resetPasswordSuccess());

      expect(router.navigate).toHaveBeenCalledWith(['']);
      expect(dispatch).toHaveBeenCalledWith(
        toastNotification('RESET_PASSWORD_SUCCESS'),
      );
    });
  });
});
