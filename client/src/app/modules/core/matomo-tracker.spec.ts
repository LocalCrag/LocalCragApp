import {
  applyMatomoTrackerSettings,
  MatomoTrackerInitState,
  MatomoTrackerInitializer,
} from './matomo-tracker';

describe('applyMatomoTrackerSettings', () => {
  let state: MatomoTrackerInitState;
  let calls: { trackerUrl: string; siteId: string }[];
  let initializer: MatomoTrackerInitializer;
  let failNext: boolean;

  beforeEach(() => {
    state = { initialized: false };
    calls = [];
    failNext = false;
    initializer = {
      initializeTracker: (config) => {
        if (failNext) {
          throw new Error('Matomo trackers have already been initialized');
        }
        calls.push(config);
      },
    };
  });

  it('skips initialization when the tracker url or site id is missing', () => {
    applyMatomoTrackerSettings(
      { matomoTrackerUrl: 'https://matomo.example', matomoSiteId: null },
      initializer,
      state,
    );
    applyMatomoTrackerSettings(
      { matomoTrackerUrl: null, matomoSiteId: '1' },
      initializer,
      state,
    );

    expect(calls).toEqual([]);
    expect(state.initialized).toBe(false);
  });

  it('skips initialization when the tracker url is not https', () => {
    for (const matomoTrackerUrl of [
      'http://matomo.example',
      'javascript:alert(1)',
      '//attacker.example',
      'matomo.example',
    ]) {
      applyMatomoTrackerSettings(
        { matomoTrackerUrl, matomoSiteId: '1' },
        initializer,
        state,
      );
    }

    expect(calls).toEqual([]);
    expect(state.initialized).toBe(false);
  });

  it('initializes the tracker once when settings include a url and site id', () => {
    applyMatomoTrackerSettings(
      {
        matomoTrackerUrl: 'https://matomo.example',
        matomoSiteId: '4',
      },
      initializer,
      state,
    );
    applyMatomoTrackerSettings(
      { matomoTrackerUrl: 'https://other.example', matomoSiteId: '9' },
      initializer,
      state,
    );

    expect(calls).toEqual([
      { trackerUrl: 'https://matomo.example', siteId: '4' },
    ]);
    expect(state.initialized).toBe(true);
  });

  it('initializes on a later settings update when the first one had no tracker', () => {
    applyMatomoTrackerSettings(
      { matomoTrackerUrl: null, matomoSiteId: null },
      initializer,
      state,
    );
    applyMatomoTrackerSettings(
      { matomoTrackerUrl: 'https://matomo.example', matomoSiteId: '2' },
      initializer,
      state,
    );

    expect(calls).toEqual([
      { trackerUrl: 'https://matomo.example', siteId: '2' },
    ]);
  });

  it('leaves the tracker uninitialized when initializeTracker throws', () => {
    failNext = true;

    expect(() =>
      applyMatomoTrackerSettings(
        { matomoTrackerUrl: 'https://matomo.example', matomoSiteId: '1' },
        initializer,
        state,
      ),
    ).toThrow('Matomo trackers have already been initialized');
    expect(state.initialized).toBe(false);
  });
});
