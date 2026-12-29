import { Action } from '@ngrx/store';
import { LoadingState } from '../../enums/loading-state';
import { LoginResponse } from '../../models/login-response';
import { TwoFactorChallenge } from '../../models/two-factor-challenge';
import { User } from '../../models/user';
import * as AuthActions from '../actions/auth.actions';
import { AuthState, initialAuthState, reducer } from './auth.reducers';

function user(id = 'user-1'): User {
  const result = new User();
  result.id = id;
  return result;
}

function challenge(token = 'token-1'): TwoFactorChallenge {
  return {
    message: 'LOGIN_TWO_FACTOR_REQUIRED',
    challengeToken: token,
    totpEnabled: true,
    emailTwoFactorEnabled: false,
    emailSent: false,
  };
}

function loginResponse(forUser: User): LoginResponse {
  const response = new LoginResponse();
  response.message = 'LOGIN_SUCCESS';
  response.user = forUser;
  return response;
}

/** A state where every field differs from the initial state. */
function busyState(): AuthState {
  return {
    loginLoadingState: LoadingState.LOADING,
    registerLoadingState: LoadingState.LOADING,
    resetPasswordLoadingState: LoadingState.LOADING,
    forgotPasswordLoadingState: LoadingState.LOADING,
    user: user('existing'),
    twoFactorChallenge: challenge('existing'),
    authResolved: true,
    refreshLoginModalOpen: true,
    refreshLoginLoadingState: LoadingState.LOADING,
    refreshLoginModalLogoutLoadingState: LoadingState.LOADING,
  };
}

describe('auth reducer', () => {
  it('starts logged out and unresolved', () => {
    const state = reducer(undefined, { type: '@@init' } as Action);

    expect(state).toEqual(initialAuthState);
    expect(state.user).toBeNull();
    expect(state.authResolved).toBe(false);
    expect(state.twoFactorChallenge).toBeNull();
  });

  it('ignores unknown actions', () => {
    const before = busyState();

    expect(reducer(before, { type: 'unknown' } as Action)).toBe(before);
  });

  const newUser = user('new');
  const newChallenge = challenge('new');

  const cases: {
    name: string;
    from: () => AuthState;
    action: Action;
    changes: Partial<AuthState>;
  }[] = [
    {
      name: 'login',
      from: () => initialAuthState,
      action: AuthActions.login({ email: 'a@b.c', password: 'pw' }),
      changes: {
        loginLoadingState: LoadingState.LOADING,
        refreshLoginLoadingState: LoadingState.LOADING,
      },
    },
    {
      name: 'loginSuccess',
      from: busyState,
      action: AuthActions.loginSuccess({
        loginResponse: loginResponse(newUser),
      }),
      changes: {
        loginLoadingState: LoadingState.DEFAULT,
        refreshLoginLoadingState: LoadingState.DEFAULT,
        refreshLoginModalOpen: false,
        twoFactorChallenge: null,
      },
    },
    {
      name: 'loginTwoFactorRequired',
      from: busyState,
      action: AuthActions.loginTwoFactorRequired({ challenge: newChallenge }),
      changes: {
        loginLoadingState: LoadingState.DEFAULT,
        refreshLoginLoadingState: LoadingState.DEFAULT,
        resetPasswordLoadingState: LoadingState.DEFAULT,
        twoFactorChallenge: newChallenge,
      },
    },
    {
      name: 'updateTwoFactorChallenge',
      from: busyState,
      action: AuthActions.updateTwoFactorChallenge({ challenge: newChallenge }),
      changes: { twoFactorChallenge: newChallenge },
    },
    {
      name: 'clearTwoFactorChallenge',
      from: busyState,
      action: AuthActions.clearTwoFactorChallenge(),
      changes: { twoFactorChallenge: null },
    },
    {
      name: 'cleanupCredentials',
      from: busyState,
      action: AuthActions.cleanupCredentials({ navigateToLogin: true }),
      changes: { user: null },
    },
    {
      name: 'loginError',
      from: busyState,
      action: AuthActions.loginError({ silent: false }),
      changes: {
        loginLoadingState: LoadingState.DEFAULT,
        refreshLoginLoadingState: LoadingState.DEFAULT,
        twoFactorChallenge: null,
      },
    },
    {
      name: 'newAuthCredentials',
      from: () => initialAuthState,
      action: AuthActions.newAuthCredentials({
        loginResponse: loginResponse(newUser),
        fromAutoLogin: true,
        initialCredentials: true,
      }),
      changes: { user: newUser, authResolved: true },
    },
    {
      name: 'autoLoginFailed',
      from: () => initialAuthState,
      action: AuthActions.autoLoginFailed(),
      changes: { authResolved: true },
    },
    {
      name: 'updateAccountSettings',
      from: busyState,
      action: AuthActions.updateAccountSettings({ user: newUser }),
      changes: { user: newUser },
    },
    {
      name: 'resetPassword',
      from: () => initialAuthState,
      action: AuthActions.resetPassword({
        resetPasswordHash: 'hash',
        password: 'pw',
      }),
      changes: { resetPasswordLoadingState: LoadingState.LOADING },
    },
    {
      name: 'resetPasswordError',
      from: busyState,
      action: AuthActions.resetPasswordError(),
      changes: { resetPasswordLoadingState: LoadingState.DEFAULT },
    },
    {
      name: 'resetPasswordSuccess',
      from: busyState,
      action: AuthActions.resetPasswordSuccess(),
      changes: { resetPasswordLoadingState: LoadingState.DEFAULT },
    },
    {
      name: 'forgotPassword',
      from: () => initialAuthState,
      action: AuthActions.forgotPassword({ email: 'a@b.c' }),
      changes: { forgotPasswordLoadingState: LoadingState.LOADING },
    },
    {
      name: 'forgotPasswordError',
      from: busyState,
      action: AuthActions.forgotPasswordError(),
      changes: { forgotPasswordLoadingState: LoadingState.DEFAULT },
    },
    {
      name: 'forgotPasswordSuccess',
      from: busyState,
      action: AuthActions.forgotPasswordSuccess(),
      changes: { forgotPasswordLoadingState: LoadingState.DEFAULT },
    },
    {
      name: 'openRefreshLoginModal',
      from: () => ({
        ...initialAuthState,
        refreshLoginLoadingState: LoadingState.LOADING,
      }),
      action: AuthActions.openRefreshLoginModal(),
      changes: {
        refreshLoginLoadingState: LoadingState.DEFAULT,
        refreshLoginModalOpen: true,
      },
    },
    {
      name: 'logoutSuccess',
      from: busyState,
      action: AuthActions.logoutSuccess({ isAutoLogout: false, silent: false }),
      changes: {
        refreshLoginLoadingState: LoadingState.DEFAULT,
        refreshLoginModalOpen: false,
        twoFactorChallenge: null,
      },
    },
  ];

  it.each(cases)(
    '$name changes only its fields',
    ({ from, action, changes }) => {
      const before = from();
      const snapshot = structuredClone(before);

      const after = reducer(before, action);

      expect(after).toEqual({ ...snapshot, ...changes });
      expect(before).toEqual(snapshot);
    },
  );

  it('keeps the user after logoutSuccess until credentials are cleaned up', () => {
    const loggedIn = { ...initialAuthState, user: user(), authResolved: true };

    const afterLogout = reducer(
      loggedIn,
      AuthActions.logoutSuccess({ isAutoLogout: false, silent: false }),
    );
    expect(afterLogout.user).not.toBeNull();

    const afterCleanup = reducer(
      afterLogout,
      AuthActions.cleanupCredentials({ navigateToLogin: true }),
    );
    expect(afterCleanup.user).toBeNull();
    expect(afterCleanup.authResolved).toBe(true);
  });
});
