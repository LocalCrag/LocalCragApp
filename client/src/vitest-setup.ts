import './vitest-blob';
import 'fake-indexeddb/auto';
import { beforeEach } from 'vitest';
import * as accountNotificationsSelectors from './app/ngrx/selectors/account-notifications.selectors';
import * as appLevelAlertsSelectors from './app/ngrx/selectors/app-level-alerts.selectors';
import * as authSelectors from './app/ngrx/selectors/auth.selectors';
import * as deviceSelectors from './app/ngrx/selectors/device.selectors';
import * as instanceSettingsSelectors from './app/ngrx/selectors/instance-settings.selectors';

// A result set by provideMockStore({ selectors }) or overrideSelector stays on
// the real, module-level selector after TestBed resets, so it would leak into
// the next test of the same file. Reset every selector first.
const selectorModules = [
  accountNotificationsSelectors,
  appLevelAlertsSelectors,
  authSelectors,
  deviceSelectors,
  instanceSettingsSelectors,
];

beforeEach(() => {
  for (const selectors of selectorModules) {
    for (const selector of Object.values(selectors)) {
      if (typeof selector === 'function' && 'clearResult' in selector) {
        selector.clearResult();
        selector.release();
      }
    }
  }
});
