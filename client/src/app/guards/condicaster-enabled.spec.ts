import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { firstValueFrom, Observable } from 'rxjs';
import { vi } from 'vitest';
import {
  InstanceSettingsState,
  initialInstanceSettingsState,
} from '../ngrx/reducers/instance-settings.reducers';
import { condicasterEnabled } from './condicaster-enabled';

describe('condicasterEnabled guard', () => {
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
      () => condicasterEnabled(null, null) as Observable<boolean>,
    );
  }

  it('opens the page when CondiCaster is enabled', async () => {
    setup({ loaded: true, condicasterEnabled: true });

    expect(await firstValueFrom(run())).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('sends the user to the start page when CondiCaster is disabled', async () => {
    setup({ loaded: true, condicasterEnabled: false });

    expect(await firstValueFrom(run())).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['']);
  });

  it('waits for the instance settings to load', () => {
    setup({ loaded: false, condicasterEnabled: false });
    const results: boolean[] = [];
    run().subscribe((result) => results.push(result));

    expect(results).toEqual([]);
    expect(navigate).not.toHaveBeenCalled();

    store.setState({
      instanceSettings: {
        ...initialInstanceSettingsState,
        loaded: true,
        condicasterEnabled: true,
      },
    });

    expect(results).toEqual([true]);
  });
});
