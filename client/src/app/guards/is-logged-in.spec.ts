import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { firstValueFrom, Observable } from 'rxjs';
import { vi } from 'vitest';
import { User } from '../models/user';
import { initialAuthState } from '../ngrx/reducers/auth.reducers';
import { isLoggedIn } from './is-logged-in';

describe('isLoggedIn guard', () => {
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
      () => isLoggedIn(null, null) as Observable<boolean>,
    );
  }

  it('lets any logged-in user through', async () => {
    setup(Object.assign(new User(), { id: 'user-1' }));

    expect(await firstValueFrom(run())).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('sends a logged-out visitor to the login page', async () => {
    setup(null);

    expect(await firstValueFrom(run())).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['login']);
  });

  it('does not redirect before the session restore has finished', () => {
    setup(null, false);
    const results: boolean[] = [];
    run().subscribe((result) => results.push(result));

    expect(results).toEqual([]);
    expect(navigate).not.toHaveBeenCalled();

    store.setState({
      auth: {
        ...initialAuthState,
        user: Object.assign(new User(), { id: 'user-1' }),
        authResolved: true,
      },
    });

    expect(results).toEqual([true]);
    expect(navigate).not.toHaveBeenCalled();
  });
});
