import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { firstValueFrom, Observable } from 'rxjs';
import { vi } from 'vitest';
import {
  InstanceSettingsState,
  initialInstanceSettingsState,
} from '../ngrx/reducers/instance-settings.reducers';
import { outdoorMode } from './outdoor-mode';

describe('outdoorMode guard', () => {
  let navigate: ReturnType<typeof vi.fn>;
  let store: MockStore;

  function setup(settings: Partial<InstanceSettingsState>) {
    navigate = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideMockStore({
          initialState: {
            instanceSettings: { ...initialInstanceSettingsState, ...settings },
          },
        }),
        { provide: Router, useValue: { navigate } },
      ],
    });
    store = TestBed.inject(MockStore);
  }

  function run(): Observable<boolean> {
    return TestBed.runInInjectionContext(
      () => outdoorMode(null, null) as Observable<boolean>,
    );
  }

  it('opens the page on an outdoor instance', async () => {
    setup({ loaded: true, gymMode: false });

    expect(await firstValueFrom(run())).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('sends the user to the start page in gym mode', async () => {
    setup({ loaded: true, gymMode: true });

    expect(await firstValueFrom(run())).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['']);
  });

  it('waits for the instance settings so a gym is not mistaken for outdoor', () => {
    setup({ loaded: false, gymMode: false });
    const results: boolean[] = [];
    run().subscribe((result) => results.push(result));

    expect(results).toEqual([]);

    store.setState({
      instanceSettings: {
        ...initialInstanceSettingsState,
        loaded: true,
        gymMode: true,
      },
    });

    expect(results).toEqual([false]);
    expect(navigate).toHaveBeenCalledWith(['']);
  });
});
