export interface MatomoTrackerSettings {
  matomoTrackerUrl?: string | null;
  matomoSiteId?: string | null;
}

export interface MatomoTrackerInitializer {
  initializeTracker(config: { trackerUrl: string; siteId: string }): void;
}

export interface MatomoTrackerInitState {
  initialized: boolean;
}

/**
 * ngx-matomo-client injects the tracker script once. A second
 * `initializeTracker` throws "Matomo trackers have already been initialized".
 * Instance settings are dispatched on startup and again on every save.
 */
export function applyMatomoTrackerSettings(
  settings: MatomoTrackerSettings,
  initializer: MatomoTrackerInitializer,
  state: MatomoTrackerInitState,
): void {
  if (state.initialized) {
    return;
  }
  if (!settings.matomoTrackerUrl || !settings.matomoSiteId) {
    return;
  }
  initializer.initializeTracker({
    trackerUrl: settings.matomoTrackerUrl,
    siteId: settings.matomoSiteId,
  });
  state.initialized = true;
}
