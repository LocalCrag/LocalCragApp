import { TestBed } from '@angular/core/testing';
import { Store } from '@ngrx/store';
import { AppState } from '../ngrx/reducers';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { AuthState, initialAuthState } from '../ngrx/reducers/auth.reducers';
import { User } from '../models/user';
import { waitForAuthState } from './wait-for-auth';

describe('waitForAuthState', () => {
  let store: MockStore;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideMockStore({ initialState: { auth: initialAuthState } }),
      ],
    });
    store = TestBed.inject(MockStore);
  });

  it('emits nothing while the session restore is pending', () => {
    const emitted: AuthState[] = [];
    waitForAuthState(store as unknown as Store<AppState>).subscribe((state) =>
      emitted.push(state),
    );

    expect(emitted).toEqual([]);
  });

  it('emits the resolved state once and completes', () => {
    const emitted: AuthState[] = [];
    let completed = false;
    waitForAuthState(store as unknown as Store<AppState>).subscribe({
      next: (state) => emitted.push(state),
      complete: () => (completed = true),
    });
    const resolved = {
      ...initialAuthState,
      user: Object.assign(new User(), { id: 'user-1' }),
      authResolved: true,
    };

    store.setState({ auth: resolved });
    store.setState({ auth: { ...resolved, user: null } });

    expect(emitted).toEqual([resolved]);
    expect(completed).toBe(true);
  });
});
