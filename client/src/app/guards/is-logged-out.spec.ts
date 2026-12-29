import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { firstValueFrom, Observable } from 'rxjs';
import { vi } from 'vitest';
import { User } from '../models/user';
import { initialAuthState } from '../ngrx/reducers/auth.reducers';
import { isLoggedOut } from './is-logged-out';

describe('isLoggedOut guard', () => {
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
      () => isLoggedOut(null, null) as Observable<boolean>,
    );
  }

  it('lets a logged-out visitor through', async () => {
    setup(null);

    expect(await firstValueFrom(run())).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('sends a logged-in user to the start page', async () => {
    setup(Object.assign(new User(), { id: 'user-1' }));

    expect(await firstValueFrom(run())).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['']);
  });

  it('waits for the session restore before letting anyone in', () => {
    setup(null, false);
    const results: boolean[] = [];
    run().subscribe((result) => results.push(result));

    expect(results).toEqual([]);

    store.setState({
      auth: {
        ...initialAuthState,
        user: Object.assign(new User(), { id: 'user-1' }),
        authResolved: true,
      },
    });

    expect(results).toEqual([false]);
    expect(navigate).toHaveBeenCalledWith(['']);
  });
});
