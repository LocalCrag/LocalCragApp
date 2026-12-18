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
  const trackerUrl = httpsTrackerUrl(settings.matomoTrackerUrl);
  if (!trackerUrl) {
    return;
  }
  initializer.initializeTracker({
    trackerUrl,
    siteId: settings.matomoSiteId,
  });
  state.initialized = true;
}

/**
 * The tracker loads `<trackerUrl>/matomo.js` as a script, so only an https URL is used.
 */
function httpsTrackerUrl(url: string): string | null {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' ? url.trim() : null;
  } catch {
    return null;
  }
}
