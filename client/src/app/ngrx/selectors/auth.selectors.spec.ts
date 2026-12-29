import { LoadingState } from '../../enums/loading-state';
import { TwoFactorChallenge } from '../../models/two-factor-challenge';
import { User } from '../../models/user';
import { AuthState, initialAuthState } from '../reducers/auth.reducers';
import {
  selectAuthResolved,
  selectCurrentUser,
  selectForgotPasswordLoadingState,
  selectIsAdmin,
  selectIsLoggedIn,
  selectIsLoggedOut,
  selectIsMember,
  selectIsModerator,
  selectIsSuperadmin,
  selectLoginLoadingState,
  selectRefreshLoginLoadingState,
  selectRefreshLoginModalLogoutLoadingState,
  selectRefreshLoginModalOpen,
  selectRegisterLoadingState,
  selectResetPasswordLoadingState,
  selectTwoFactorChallenge,
} from './auth.selectors';

function rootState(auth: Partial<AuthState>) {
  return { auth: { ...initialAuthState, ...auth } };
}

function user(roles: Partial<User> = {}): User {
  return Object.assign(new User(), {
    id: 'user-1',
    superadmin: false,
    admin: false,
    moderator: false,
    member: false,
    ...roles,
  });
}

describe('auth selectors', () => {
  it('report a logged-out visitor', () => {
    const state = rootState({ user: null });

    expect(selectIsLoggedIn(state)).toBe(false);
    expect(selectIsLoggedOut(state)).toBe(true);
    expect(selectCurrentUser(state)).toBeNull();
    expect(selectIsSuperadmin(state)).toBe(false);
    expect(selectIsAdmin(state)).toBe(false);
    expect(selectIsModerator(state)).toBe(false);
    expect(selectIsMember(state)).toBe(false);
  });

  it('report a logged-in user without roles', () => {
    const current = user();
    const state = rootState({ user: current });

    expect(selectIsLoggedIn(state)).toBe(true);
    expect(selectIsLoggedOut(state)).toBe(false);
    expect(selectCurrentUser(state)).toBe(current);
    expect(selectIsSuperadmin(state)).toBe(false);
    expect(selectIsAdmin(state)).toBe(false);
    expect(selectIsModerator(state)).toBe(false);
    expect(selectIsMember(state)).toBe(false);
  });

  it.each([
    ['superadmin', selectIsSuperadmin],
    ['admin', selectIsAdmin],
    ['moderator', selectIsModerator],
    ['member', selectIsMember],
  ] as const)('read the %s role from the user', (role, selector) => {
    expect(selector(rootState({ user: user({ [role]: true }) }))).toBe(true);
  });

  it('treat a missing role flag as false', () => {
    const current = Object.assign(new User(), { id: 'user-1' });

    expect(selectIsAdmin(rootState({ user: current }))).toBe(false);
    expect(selectIsModerator(rootState({ user: current }))).toBe(false);
  });

  it('expose the loading states, challenge and flags', () => {
    const challenge: TwoFactorChallenge = {
      message: 'LOGIN_TWO_FACTOR_REQUIRED',
      challengeToken: 'token',
      totpEnabled: true,
      emailTwoFactorEnabled: true,
      emailSent: true,
    };
    const state = rootState({
      loginLoadingState: LoadingState.LOADING,
      registerLoadingState: LoadingState.INITIAL_LOADING,
      resetPasswordLoadingState: LoadingState.LOADING,
      forgotPasswordLoadingState: LoadingState.INITIAL_LOADING,
      refreshLoginLoadingState: LoadingState.LOADING,
      refreshLoginModalLogoutLoadingState: LoadingState.INITIAL_LOADING,
      refreshLoginModalOpen: true,
      authResolved: true,
      twoFactorChallenge: challenge,
    });

    expect(selectLoginLoadingState(state)).toBe(LoadingState.LOADING);
    expect(selectRegisterLoadingState(state)).toBe(
      LoadingState.INITIAL_LOADING,
    );
    expect(selectResetPasswordLoadingState(state)).toBe(LoadingState.LOADING);
    expect(selectForgotPasswordLoadingState(state)).toBe(
      LoadingState.INITIAL_LOADING,
    );
    expect(selectRefreshLoginLoadingState(state)).toBe(LoadingState.LOADING);
    expect(selectRefreshLoginModalLogoutLoadingState(state)).toBe(
      LoadingState.INITIAL_LOADING,
    );
    expect(selectRefreshLoginModalOpen(state)).toBe(true);
    expect(selectAuthResolved(state)).toBe(true);
    expect(selectTwoFactorChallenge(state)).toBe(challenge);
  });
});
