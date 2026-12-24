import { EnvironmentProviders } from '@angular/core';
import packageInfo from '../../package.json';
import { buildVersion } from './build-info';

/** Compile-time false in prod — DCE drops mock GPS dynamic import. */
export const mockGpsRecording = false;

export const environment = {
  production: true,
  apiHost: '',
  skippedSlug: '_default',
  version: buildVersion ?? packageInfo.version,
};

/**
 * Production builds don't provide the NgRx store devtools: they would expose
 * every action (the login action carries the password) to browser extensions.
 * This file must not import `@ngrx/store-devtools`, so the bundle leaves it out.
 */
export const storeDevtoolsProviders: EnvironmentProviders[] = [];
