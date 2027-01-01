import { Injectable, inject } from '@angular/core';
import * as Sentry from '@sentry/angular';
import { MatomoInitializerService, MatomoTracker } from 'ngx-matomo-client';
import { InstanceSettings } from '../../models/instance-settings';
import {
  SENTRY_IGNORED_NETWORK_ERROR_PATTERNS,
  shouldDropSentryEvent,
} from '../../utility/sentry-network-error';
import {
  isLocalStorageAccessDeniedEvent,
  isLocalStorageAccessError,
  LOCAL_STORAGE_ACCESS_DENIED_PATTERN,
  readLocalStorageItem,
  writeLocalStorageItem,
} from '../../utility/local-storage';
import { scrubOneTimeTokensDeep } from '../../utility/one-time-token-url';
import { shouldCreateSentryRequestSpan } from '../../utility/sentry-request-span';
import { environment } from '../../../environments/environment';
import {
  applyMatomoTrackerSettings,
  MatomoTrackerInitState,
} from '../../modules/core/matomo-tracker';

/** Bump when the consent question changes so an earlier accept is asked again. */
export const TRACKING_CONSENT_VERSION = 2;
const TRACKING_CONSENT_KEY = 'trackingConsent';

export interface TrackingConsent {
  version: number;
  errorTracking: boolean;
  analytics: boolean;
}

export function readTrackingConsent(): TrackingConsent | null {
  const raw = readLocalStorageItem(TRACKING_CONSENT_KEY);
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as TrackingConsent;
    if (
      parsed?.version !== TRACKING_CONSENT_VERSION ||
      typeof parsed.errorTracking !== 'boolean' ||
      typeof parsed.analytics !== 'boolean'
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writeTrackingConsent(consent: TrackingConsent): void {
  writeLocalStorageItem(TRACKING_CONSENT_KEY, JSON.stringify(consent));
}

/**
 * Starts Sentry and Matomo only after the visitor allows them.
 * A later denial stops a tracker that was already started.
 * A missing or outdated consent record leaves both off.
 */
@Injectable({
  providedIn: 'root',
})
export class TrackingConsentService {
  private matomo = inject(MatomoInitializerService);
  private matomoTracker = inject(MatomoTracker);
  private settings: InstanceSettings | null = null;
  private sentryStarted = false;
  private matomoState: MatomoTrackerInitState = { initialized: false };

  rememberSettings(settings: InstanceSettings): void {
    this.settings = settings;
    this.apply();
  }

  apply(): void {
    const consent = readTrackingConsent();
    if (!consent || !this.settings) {
      return;
    }
    if (consent.errorTracking) {
      this.startSentry(this.settings);
    } else {
      this.stopSentry();
    }
    if (consent.analytics) {
      if (this.matomoState.initialized) {
        this.matomoTracker.forgetUserOptOut();
      }
      applyMatomoTrackerSettings(this.settings, this.matomo, this.matomoState);
    } else if (this.matomoState.initialized) {
      this.matomoTracker.optUserOut();
    }
  }

  private stopSentry(): void {
    if (!this.sentryStarted) {
      return;
    }
    Sentry.close();
    this.sentryStarted = false;
  }

  private startSentry(settings: InstanceSettings): void {
    if (this.sentryStarted || !settings.sentryEnabled || !settings.sentryDsn) {
      return;
    }
    this.sentryStarted = true;
    Sentry.init({
      dsn: settings.sentryDsn,
      integrations: [
        Sentry.browserTracingIntegration({
          // No spans for map tile, glyph and sprite requests to other hosts.
          shouldCreateSpanForRequest: (url) =>
            shouldCreateSentryRequestSpan(
              url,
              window.location.href,
              environment.apiHost,
            ),
        }),
        Sentry.replayIntegration({
          beforeAddRecordingEvent: scrubOneTimeTokensDeep,
        }),
      ],
      ignoreErrors: [
        ...SENTRY_IGNORED_NETWORK_ERROR_PATTERNS,
        LOCAL_STORAGE_ACCESS_DENIED_PATTERN,
      ],
      beforeSend(event, hint) {
        if (
          shouldDropSentryEvent(event, hint) ||
          isLocalStorageAccessError(hint?.originalException) ||
          isLocalStorageAccessDeniedEvent(event)
        ) {
          return null;
        }
        return scrubOneTimeTokensDeep(event);
      },
      beforeSendTransaction: scrubOneTimeTokensDeep,
      tracesSampleRate: 0.1,
      tracePropagationTargets: ['localhost', '127.0.0.1'],
      // No continuous session recording. A replay is only sent when an error
      // happens, and then covers the buffered minute before it.
      replaysSessionSampleRate: 0,
      replaysOnErrorSampleRate: 1.0,
    });
  }
}
