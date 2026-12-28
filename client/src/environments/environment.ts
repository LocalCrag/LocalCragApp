import { EnvironmentProviders } from '@angular/core';
import { provideStoreDevtools } from '@ngrx/store-devtools';
import packageInfo from '../../package.json';

/**
 * Top-level flag (not nested under `environment`) so production builds can
 * dead-code-eliminate dynamic imports gated on this constant.
 */
export const mockGpsRecording = true;

export const environment = {
  production: false,
  apiHost: 'http://localhost:5000',
  skippedSlug: '_default',
  version: packageInfo.version,
};

/**
 * NgRx store devtools. They expose every action and the whole state to browser
 * extensions, so only non-production builds provide them. The production
 * environment file doesn't import the package, which keeps it out of the bundle.
 */
export const storeDevtoolsProviders: EnvironmentProviders[] = [
  provideStoreDevtools({ maxAge: 25, connectInZone: false }),
];
