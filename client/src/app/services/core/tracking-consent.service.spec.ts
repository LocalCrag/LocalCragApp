import { TestBed } from '@angular/core/testing';
import { MatomoInitializerService, MatomoTracker } from 'ngx-matomo-client';
import { InstanceSettings } from '../../models/instance-settings';
import {
  readTrackingConsent,
  TRACKING_CONSENT_VERSION,
  TrackingConsentService,
  writeTrackingConsent,
} from './tracking-consent.service';

const sentry = vi.hoisted(() => ({
  init: vi.fn(),
  close: vi.fn(),
  browserTracingIntegration: vi.fn(() => ({ name: 'tracing' })),
  replayIntegration: vi.fn(() => ({ name: 'replay' })),
}));

vi.mock('@sentry/angular', () => sentry);

const KEY = 'trackingConsent';

function settings(patch: Partial<InstanceSettings> = {}): InstanceSettings {
  return {
    sentryEnabled: true,
    sentryDsn: 'https://key@sentry.example/1',
    matomoTrackerUrl: 'https://matomo.example',
    matomoSiteId: '3',
    ...patch,
  } as InstanceSettings;
}

function consent(errorTracking: boolean, analytics: boolean): void {
  writeTrackingConsent({
    version: TRACKING_CONSENT_VERSION,
    errorTracking,
    analytics,
  });
}

describe('tracking consent storage', () => {
  afterEach(() => localStorage.removeItem(KEY));

  it('round-trips a consent record', () => {
    consent(true, false);
    expect(readTrackingConsent()).toEqual({
      version: TRACKING_CONSENT_VERSION,
      errorTracking: true,
      analytics: false,
    });
  });

  it.each([
    ['missing', null],
    ['invalid JSON', '{'],
    [
      'outdated version',
      JSON.stringify({ version: 1, errorTracking: true, analytics: true }),
    ],
    [
      'non-boolean flags',
      JSON.stringify({
        version: TRACKING_CONSENT_VERSION,
        errorTracking: 'yes',
        analytics: true,
      }),
    ],
  ])('ignores a %s record', (_name, raw) => {
    if (raw !== null) {
      localStorage.setItem(KEY, raw);
    }
    expect(readTrackingConsent()).toBeNull();
  });
});

describe('TrackingConsentService', () => {
  let service: TrackingConsentService;
  let initializeTracker: ReturnType<typeof vi.fn>;
  let tracker: {
    optUserOut: ReturnType<typeof vi.fn>;
    forgetUserOptOut: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    localStorage.removeItem(KEY);
    Object.values(sentry).forEach((fn) => fn.mockClear());
    initializeTracker = vi.fn();
    tracker = { optUserOut: vi.fn(), forgetUserOptOut: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: MatomoInitializerService, useValue: { initializeTracker } },
        { provide: MatomoTracker, useValue: tracker },
      ],
    });
    service = TestBed.inject(TrackingConsentService);
  });

  afterEach(() => localStorage.removeItem(KEY));

  it('starts nothing without consent', () => {
    service.rememberSettings(settings());
    expect(sentry.init).not.toHaveBeenCalled();
    expect(initializeTracker).not.toHaveBeenCalled();
  });

  it('does nothing before settings are known', () => {
    consent(true, true);
    service.apply();
    expect(sentry.init).not.toHaveBeenCalled();
    expect(initializeTracker).not.toHaveBeenCalled();
  });

  it('starts Sentry once with the DSN and privacy options', () => {
    consent(true, false);
    service.rememberSettings(settings());
    service.apply();
    expect(sentry.init).toHaveBeenCalledTimes(1);
    const options = sentry.init.mock.calls[0][0];
    expect(options.dsn).toBe('https://key@sentry.example/1');
    expect(options.replaysSessionSampleRate).toBe(0);
    expect(options.replaysOnErrorSampleRate).toBe(1);
    expect(initializeTracker).not.toHaveBeenCalled();
  });

  it('creates request spans for the app but not for map tile hosts', () => {
    consent(true, false);
    service.rememberSettings(settings());
    const tracingCalls = sentry.browserTracingIntegration.mock
      .calls as unknown as Array<
      [{ shouldCreateSpanForRequest: (url: string) => boolean }]
    >;
    const { shouldCreateSpanForRequest } = tracingCalls[0][0];
    expect(shouldCreateSpanForRequest('/api/crags')).toBe(true);
    expect(
      shouldCreateSpanForRequest(`${window.location.origin}/api/crags`),
    ).toBe(true);
    expect(
      shouldCreateSpanForRequest(
        'https://tiles.mapterhorn.com/12/2148/1387.webp',
      ),
    ).toBe(false);
    expect(
      shouldCreateSpanForRequest(
        'https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/0-255.pbf',
      ),
    ).toBe(false);
  });

  it('drops local storage denial events in beforeSend', () => {
    consent(true, false);
    service.rememberSettings(settings());
    const { beforeSend } = sentry.init.mock.calls[0][0];
    const denied =
      "Failed to read the 'localStorage' property from 'Window': Access is denied for this document.";
    expect(
      beforeSend(
        { exception: { values: [{ type: 'SecurityError', value: denied }] } },
        {},
      ),
    ).toBeNull();
    const event = { message: 'boom' };
    expect(beforeSend(event, {})).toEqual(event);
  });

  it('does not start Sentry when the instance disables it', () => {
    consent(true, false);
    service.rememberSettings(settings({ sentryEnabled: false }));
    service.rememberSettings(settings({ sentryDsn: '' }));
    expect(sentry.init).not.toHaveBeenCalled();
  });

  it('closes Sentry after consent is withdrawn', () => {
    consent(true, false);
    service.rememberSettings(settings());
    consent(false, false);
    service.apply();
    expect(sentry.close).toHaveBeenCalledTimes(1);
    service.apply();
    expect(sentry.close).toHaveBeenCalledTimes(1);
  });

  it('initializes Matomo once and opts out and back in', () => {
    consent(false, true);
    service.rememberSettings(settings());
    expect(initializeTracker).toHaveBeenCalledWith({
      trackerUrl: 'https://matomo.example',
      siteId: '3',
    });

    consent(false, false);
    service.apply();
    expect(tracker.optUserOut).toHaveBeenCalledTimes(1);

    consent(false, true);
    service.apply();
    expect(tracker.forgetUserOptOut).toHaveBeenCalledTimes(1);
    expect(initializeTracker).toHaveBeenCalledTimes(1);
  });

  it('does not opt out a tracker that never started', () => {
    consent(false, false);
    service.rememberSettings(settings());
    expect(tracker.optUserOut).not.toHaveBeenCalled();
  });
});
