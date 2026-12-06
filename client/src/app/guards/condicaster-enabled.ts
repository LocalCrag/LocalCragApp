import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Store } from '@ngrx/store';
import { filter, map, take } from 'rxjs/operators';
import { selectInstanceSettingsState } from '../ngrx/selectors/instance-settings.selectors';

/** The quota page exists only after a CondiCaster API key is saved. */
export const condicasterEnabled: CanActivateFn = () => {
  const store = inject(Store);
  const router = inject(Router);
  return store.select(selectInstanceSettingsState).pipe(
    filter((settings) => settings.loaded),
    take(1),
    map((settings) => {
      if (settings.condicasterEnabled) {
        return true;
      }
      router.navigate(['']);
      return false;
    }),
  );
};
