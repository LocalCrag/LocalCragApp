import { TestBed } from '@angular/core/testing';
import { CanActivateFn, Router } from '@angular/router';
import { provideMockStore } from '@ngrx/store/testing';
import { firstValueFrom, Observable } from 'rxjs';
import { vi } from 'vitest';
import { environment } from '../../environments/environment';
import { initialInstanceSettingsState } from '../ngrx/reducers/instance-settings.reducers';
import { skipHierarchy } from './skip-hierarchy';

const skipped = environment.skippedSlug;

describe('skipHierarchy guard', () => {
  let navigate: ReturnType<typeof vi.fn>;

  function run(
    guard: CanActivateFn,
    skippedHierarchyLayers: number,
  ): Promise<boolean> {
    navigate = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideMockStore({
          initialState: {
            instanceSettings: {
              ...initialInstanceSettingsState,
              loaded: true,
              skippedHierarchyLayers,
            },
          },
        }),
        { provide: Router, useValue: { navigate } },
      ],
    });
    return firstValueFrom(
      TestBed.runInInjectionContext(
        () => guard(null, null) as Observable<boolean>,
      ),
    );
  }

  it('lets the route through below the threshold', async () => {
    expect(await run(skipHierarchy(1, ['/topo']), 0)).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('lets a crag route through when only the region is skipped', async () => {
    expect(await run(skipHierarchy(2, ['/topo']), 1)).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
  });

  it.each([
    [1, ['/topo', skipped]],
    [2, ['/topo', skipped, skipped]],
  ])(
    'rewrites the region page to the next layer for %s skipped layers',
    async (layers, route) => {
      expect(await run(skipHierarchy(1, ['/topo']), layers)).toBe(false);
      expect(navigate).toHaveBeenCalledWith(route, {
        skipLocationChange: true,
      });
    },
  );

  it.each([
    [1, ['/topo', skipped, 'lines']],
    [2, ['/topo', skipped, skipped, 'lines']],
  ])('keeps the postfix after %s skipped slugs', async (layers, route) => {
    expect(await run(skipHierarchy(1, ['/topo'], ['lines']), layers)).toBe(
      false,
    );
    expect(navigate).toHaveBeenCalledWith(route, {
      skipLocationChange: true,
    });
  });

  it('uses a fixed route when the route is not dynamic', async () => {
    const guard = skipHierarchy(1, ['/topo', skipped], ['sectors'], false);

    expect(await run(guard, 2)).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['/topo', skipped, 'sectors'], {
      skipLocationChange: true,
    });
  });

  it('rewrites a crag page when region and crag are skipped', async () => {
    const guard = skipHierarchy(
      2,
      ['/topo', skipped, skipped],
      ['areas'],
      false,
    );

    expect(await run(guard, 2)).toBe(false);
    expect(navigate).toHaveBeenCalledWith(
      ['/topo', skipped, skipped, 'areas'],
      { skipLocationChange: true },
    );
  });
});
