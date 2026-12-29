import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { firstValueFrom, Observable } from 'rxjs';
import { vi } from 'vitest';
import { User } from '../models/user';
import { AuthState, initialAuthState } from '../ngrx/reducers/auth.reducers';
import {
  InstanceSettingsState,
  initialInstanceSettingsState,
} from '../ngrx/reducers/instance-settings.reducers';
import { canContributeTopo } from './can-contribute-topo';

function user(fields: Partial<User> = {}): User {
  return Object.assign(new User(), {
    id: 'user-1',
    moderator: false,
    suggestionsEnabled: true,
    ...fields,
  });
}

const outdoorSuggestions: Partial<InstanceSettingsState> = {
  loaded: true,
  gymMode: false,
  suggestionsEnabled: true,
};

describe('canContributeTopo guard', () => {
  let navigate: ReturnType<typeof vi.fn>;
  let store: MockStore;

  function state(
    auth: Partial<AuthState>,
    settings: Partial<InstanceSettingsState>,
  ) {
    return {
      auth: { ...initialAuthState, authResolved: true, ...auth },
      instanceSettings: { ...initialInstanceSettingsState, ...settings },
    };
  }

  function setup(
    auth: Partial<AuthState>,
    settings: Partial<InstanceSettingsState>,
  ) {
    navigate = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideMockStore({ initialState: state(auth, settings) }),
        { provide: Router, useValue: { navigate } },
      ],
    });
    store = TestBed.inject(MockStore);
  }

  function run(): Observable<boolean> {
    return TestBed.runInInjectionContext(
      () => canContributeTopo(null, null) as Observable<boolean>,
    );
  }

  it('lets a moderator through before the settings load', async () => {
    setup(
      { user: user({ moderator: true, suggestionsEnabled: false }) },
      { loaded: false, gymMode: true },
    );

    expect(await firstValueFrom(run())).toBe(true);
  });

  it('lets a user with suggestions enabled through', async () => {
    setup({ user: user() }, outdoorSuggestions);

    expect(await firstValueFrom(run())).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
  });

  it.each([
    [
      'suggestions are off for the instance',
      user(),
      { ...outdoorSuggestions, suggestionsEnabled: false },
    ],
    [
      'suggestions are off for the user',
      user({ suggestionsEnabled: false }),
      outdoorSuggestions,
    ],
    ['the instance is a gym', user(), { ...outdoorSuggestions, gymMode: true }],
  ])(
    'sends a user to the start page when %s',
    async (_name, authUser, settings) => {
      setup({ user: authUser }, settings);

      expect(await firstValueFrom(run())).toBe(false);
      expect(navigate).toHaveBeenCalledWith(['']);
    },
  );

  it('sends a logged-out visitor to the login page', async () => {
    setup({ user: null }, outdoorSuggestions);

    expect(await firstValueFrom(run())).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });

  it('waits for the session restore and the settings of a non-moderator', () => {
    setup({ user: null, authResolved: false }, { loaded: false });
    const results: boolean[] = [];
    run().subscribe((result) => results.push(result));

    store.setState(state({ user: user() }, { loaded: false }));
    expect(results).toEqual([]);

    store.setState(state({ user: user() }, outdoorSuggestions));
    expect(results).toEqual([true]);
  });
});
