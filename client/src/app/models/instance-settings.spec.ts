import { FaDefaultFormat } from '../enums/fa-default-format';
import { LandingPage } from '../enums/landing-page';
import { StartingPosition } from '../enums/starting-position';
import { File } from './file';
import {
  InstanceSettings,
  RANKING_PAST_WEEKS_ALL,
  rankingPastWeeksFromForm,
  rankingPastWeeksToForm,
} from './instance-settings';

/** All keys of `instance_settings_args` in server/src/webargs_schemas/instance_settings_args.py. */
const INSTANCE_SETTINGS_ARGS = [
  'arrowColor',
  'arrowHighlightColor',
  'arrowHighlightTextColor',
  'arrowTextColor',
  'barChartAccentColor',
  'barChartColor',
  'bgImage',
  'colorLinesByScale',
  'condicasterApiKey',
  'copyrightOwner',
  'darkBarChartAccentColor',
  'darkBarChartColor',
  'darkLogoImage',
  'defaultStartingPosition',
  'displayUserGrades',
  'displayUserRatings',
  'faDefaultFormat',
  'faviconImage',
  'gymMode',
  'instanceName',
  'landingPage',
  'landingPageSlug',
  'language',
  'logoImage',
  'mailGreeting',
  'mapBaseLayers',
  'mapOverlays',
  'matomoSiteId',
  'matomoTrackerUrl',
  'moderatorGameEnabled',
  'noClosedProjects',
  'rankingPastWeeks',
  'skippedHierarchicalLayers',
  'softGating',
  'suggestionsEnabled',
  'timezone',
  'videoUploadsEnabled',
];

const file = (id: string) => ({
  id,
  filename: `${id}.png`,
  width: 1,
  height: 1,
});

const payload = {
  timeUpdated: '2026-05-01T07:00:00',
  instanceName: 'LocalCrag',
  copyrightOwner: 'Club',
  mailGreeting: 'Hi',
  logoImage: file('logo'),
  darkLogoImage: file('dark'),
  faviconImage: file('fav'),
  bgImage: null,
  arrowColor: '#111111',
  arrowTextColor: '#222222',
  arrowHighlightColor: '#333333',
  arrowHighlightTextColor: '#444444',
  barChartColor: 'rgb(1,1,1)',
  barChartAccentColor: 'rgb(2,2,2)',
  darkBarChartColor: 'rgb(3,3,3)',
  darkBarChartAccentColor: 'rgb(4,4,4)',
  matomoTrackerUrl: 'https://matomo.example',
  matomoSiteId: '1',
  condicasterApiKey: 'key',
  condicasterEnabled: true,
  mapBaseLayers: [
    {
      id: 'osm',
      name: 'OSM',
      styleUrl: 'https://tiles.example/style.json',
      topoDefault: true,
      rockExplorerDefault: false,
      defaultOverlayIds: ['geo'],
    },
    { id: '', name: 'broken' },
  ],
  mapOverlays: [
    {
      id: 'geo',
      name: 'Geology',
      sourceKind: 'tiles',
      url: 'https://tiles.example/{z}/{x}/{y}.png',
      type: 'raster',
      opacity: 0.7,
      tileSize: 512,
    },
    { name: 'no id' },
  ],
  maxFileSize: 100,
  maxImageSize: 10,
  sentryEnabled: true,
  sentryDsn: 'https://sentry.example/1',
  gymMode: false,
  landingPage: LandingPage.TOPO,
  landingPageSlug: null,
  displayUserGrades: true,
  colorLinesByScale: true,
  displayUserRatings: false,
  noClosedProjects: true,
  suggestionsEnabled: true,
  moderatorGameEnabled: true,
  videoUploadsEnabled: true,
  softGating: true,
  skippedHierarchicalLayers: 1,
  faDefaultFormat: FaDefaultFormat.YEAR,
  defaultStartingPosition: StartingPosition.SIT,
  rankingPastWeeks: 12,
  language: 'de',
  timezone: 'Europe/Berlin',
};

describe('InstanceSettings', () => {
  it('deserializes images, map layers and flags', () => {
    const settings = InstanceSettings.deserialize(payload);
    expect(settings.timeUpdated).toEqual(new Date('2026-05-01T07:00:00Z'));
    expect(settings.logoImage.id).toBe('logo');
    expect(settings.bgImage).toBeNull();
    expect(settings.mapBaseLayers.map((l) => l.id)).toEqual(['osm']);
    expect(settings.mapOverlays.map((o) => o.id)).toEqual(['geo']);
    expect(settings.condicasterEnabled).toBe(true);
    expect(settings.landingPage).toBe(LandingPage.TOPO);
    expect(settings.timezone).toBe('Europe/Berlin');
  });

  it('applies defaults for missing fields', () => {
    const settings = InstanceSettings.deserialize({});
    expect(settings.landingPage).toBe(LandingPage.NEWS);
    expect(settings.landingPageSlug).toBeNull();
    expect(settings.timezone).toBe('UTC');
    expect(settings.suggestionsEnabled).toBe(true);
    expect(settings.colorLinesByScale).toBe(false);
    expect(settings.moderatorGameEnabled).toBe(false);
    expect(settings.videoUploadsEnabled).toBe(false);
    expect(settings.softGating).toBe(false);
    expect(settings.condicasterEnabled).toBe(false);
    expect(settings.condicasterApiKey).toBeNull();
    expect(settings.mapBaseLayers).toEqual([]);
    expect(settings.mapOverlays).toEqual([]);
    expect(settings.logoImage).toBeNull();
  });

  it('serializes every field instance_settings_args accepts', () => {
    const body = InstanceSettings.serialize(
      InstanceSettings.deserialize(payload),
    );
    expect(Object.keys(body).sort()).toEqual(INSTANCE_SETTINGS_ARGS);
    expect(body).toMatchObject({
      logoImage: 'logo',
      darkLogoImage: 'dark',
      faviconImage: 'fav',
      bgImage: null,
      landingPage: 'TOPO',
      rankingPastWeeks: 12,
      timezone: 'Europe/Berlin',
    });
    expect(body.mapOverlays[0]).toEqual({
      id: 'geo',
      name: 'Geology',
      sourceKind: 'tiles',
      url: 'https://tiles.example/{z}/{x}/{y}.png',
      type: 'raster',
      opacity: 0.7,
      tileSize: 512,
    });
    expect(body.mapBaseLayers[0]).toEqual(payload.mapBaseLayers[0]);
  });

  it('builds patches with only server keys', () => {
    for (const patch of [
      InstanceSettings.serializeAppearancePatch({
        logoImage: File.deserialize(file('logo')),
        darkLogoImage: null,
        faviconImage: null,
        bgImage: File.deserialize(file('bg')),
        arrowColor: '#1',
        arrowTextColor: '#2',
        arrowHighlightColor: '#3',
        arrowHighlightTextColor: '#4',
        colorLinesByScale: false,
        barChartColor: 'a',
        barChartAccentColor: 'b',
        darkBarChartColor: 'c',
        darkBarChartAccentColor: 'd',
      }),
      InstanceSettings.serializeStoragePatch({ videoUploadsEnabled: true }),
      InstanceSettings.serializeAnalyticsPatch({
        matomoTrackerUrl: null,
        matomoSiteId: null,
        condicasterApiKey: '  ',
      }),
      InstanceSettings.serializeMapsPatch({
        mapBaseLayers: [],
        mapOverlays: [],
      }),
    ]) {
      expect(INSTANCE_SETTINGS_ARGS).toEqual(
        expect.arrayContaining(Object.keys(patch)),
      );
    }
  });

  it('sends image ids in the appearance patch', () => {
    const patch = InstanceSettings.serializeAppearancePatch({
      logoImage: File.deserialize(file('logo')),
      darkLogoImage: null,
      faviconImage: null,
      bgImage: null,
    } as never);
    expect(patch.logoImage).toBe('logo');
    expect(patch.darkLogoImage).toBeNull();
  });

  it('trims the CondiCaster key and clears a blank one', () => {
    const base = { matomoTrackerUrl: null, matomoSiteId: null };
    expect(
      InstanceSettings.serializeAnalyticsPatch({
        ...base,
        condicasterApiKey: '  abc ',
      }).condicasterApiKey,
    ).toBe('abc');
    expect(
      InstanceSettings.serializeAnalyticsPatch({
        ...base,
        condicasterApiKey: '   ',
      }).condicasterApiKey,
    ).toBeNull();
  });

  it('maps the "all weeks" form value to null in the general patch', () => {
    const patch = InstanceSettings.serializeGeneralPatch({
      rankingPastWeeks: RANKING_PAST_WEEKS_ALL,
    } as never);
    expect(patch.rankingPastWeeks).toBeNull();
  });

  it('converts the ranking window between API and form', () => {
    expect(rankingPastWeeksToForm(null)).toBe(RANKING_PAST_WEEKS_ALL);
    expect(rankingPastWeeksToForm(4)).toBe(4);
    expect(rankingPastWeeksFromForm(RANKING_PAST_WEEKS_ALL)).toBeNull();
    expect(rankingPastWeeksFromForm(null)).toBeNull();
    expect(rankingPastWeeksFromForm(8)).toBe(8);
  });
});
