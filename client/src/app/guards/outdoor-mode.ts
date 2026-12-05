import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Store } from '@ngrx/store';
import { filter, map, take } from 'rxjs/operators';
import { selectInstanceSettingsState } from '../ngrx/selectors/instance-settings.selectors';

/** Suggestions are an outdoor feature. Gym mode has no suggestion pages. */
export const outdoorMode: CanActivateFn = () => {
  const store = inject(Store);
  const router = inject(Router);
  return store.select(selectInstanceSettingsState).pipe(
    filter((settings) => settings.loaded),
    take(1),
    map((settings) => {
      if (!settings.gymMode) {
        return true;
      }
      router.navigate(['']);
      return false;
    }),
  );
};
