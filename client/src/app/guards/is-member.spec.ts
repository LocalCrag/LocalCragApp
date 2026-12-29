import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { firstValueFrom, Observable } from 'rxjs';
import { vi } from 'vitest';
import { User } from '../models/user';
import { initialAuthState } from '../ngrx/reducers/auth.reducers';
import { isMember } from './is-member';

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

describe('isMember guard', () => {
  let navigate: ReturnType<typeof vi.fn>;
  let store: MockStore;

  function setup(authUser: User | null, authResolved = true) {
    navigate = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideMockStore({
          initialState: {
            auth: { ...initialAuthState, user: authUser, authResolved },
          },
        }),
        { provide: Router, useValue: { navigate } },
      ],
    });
    store = TestBed.inject(MockStore);
  }

  function run(): Observable<boolean> {
    return TestBed.runInInjectionContext(
      () => isMember(null, null) as Observable<boolean>,
    );
  }

  it('lets a user with the member role through', async () => {
    setup(user({ member: true }));

    expect(await firstValueFrom(run())).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
  });

  it.each([
    ['a user without roles', {}],
    ...(['superadmin', 'admin', 'moderator', 'member'] as const)
      .filter((role) => role !== 'member')
      .map((role) => [`a user with only the ${role} role`, { [role]: true }]),
  ] as [string, Partial<User>][])(
    'sends %s to the start page',
    async (_name, roles) => {
      setup(user(roles));

      expect(await firstValueFrom(run())).toBe(false);
      expect(navigate).toHaveBeenCalledWith(['']);
    },
  );

  it('sends a logged-out visitor to the login page', async () => {
    setup(null);

    expect(await firstValueFrom(run())).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });

  it('waits until the session restore has finished', () => {
    setup(null, false);
    const results: boolean[] = [];
    run().subscribe((result) => results.push(result));

    expect(results).toEqual([]);
    expect(navigate).not.toHaveBeenCalled();

    store.setState({
      auth: {
        ...initialAuthState,
        user: user({ member: true }),
        authResolved: true,
      },
    });

    expect(results).toEqual([true]);
  });
});
