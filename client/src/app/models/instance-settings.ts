import { File } from './file';
import { FaDefaultFormat } from '../enums/fa-default-format';
import { LandingPage } from '../enums/landing-page';
import { StartingPosition } from '../enums/starting-position';
import { LanguageCode } from '../utility/types/language';
import { parseServerUtcDate } from '../utility/parse-server-utc-date';
import { MapBaseLayer } from './map-base-layer';
import { MapOverlay } from './map-overlay';

/**
 * Form value for "all weeks". The select renders no label for `null`, and `0`
 * is not a real ranking window (those start at 1).
 */
export const RANKING_PAST_WEEKS_ALL = 0;

export function rankingPastWeeksToForm(value: number | null): number {
  return value ?? RANKING_PAST_WEEKS_ALL;
}

export function rankingPastWeeksFromForm(value: number | null): number | null {
  return value === RANKING_PAST_WEEKS_ALL || value == null ? null : value;
}

export type InstanceSettingsPatch = Record<string, unknown>;

export class InstanceSettings {
  timeUpdated: Date;
  instanceName: string;
  copyrightOwner: string;
  mailGreeting: string;
  logoImage: File;
  darkLogoImage: File;
  faviconImage: File;
  bgImage: File;
  arrowColor: string;
  arrowTextColor: string;
  arrowHighlightColor: string;
  arrowHighlightTextColor: string;
  barChartColor: string;
  barChartAccentColor: string;
  darkBarChartColor: string;
  darkBarChartAccentColor: string;
  matomoTrackerUrl: string;
  matomoSiteId: string;
  condicasterApiKey: string | null;
  condicasterEnabled: boolean;
  mapBaseLayers: MapBaseLayer[];
  mapOverlays: MapOverlay[];
  maxFileSize: number;
  maxImageSize: number;
  sentryEnabled: boolean;
  sentryDsn: string;
  gymMode: boolean;
  landingPage: LandingPage;
  landingPageSlug: string | null;
  displayUserGrades: boolean;
  colorLinesByScale: boolean;
  displayUserRatings: boolean;
  noClosedProjects: boolean;
  suggestionsEnabled: boolean;
  moderatorGameEnabled: boolean;
  videoUploadsEnabled: boolean;
  softGating: boolean;
  skippedHierarchicalLayers: number;
  faDefaultFormat: FaDefaultFormat;
  defaultStartingPosition: StartingPosition;
  rankingPastWeeks: number | null;
  language: LanguageCode;
  timezone: string;

  public static deserialize(payload: any): InstanceSettings {
    const instanceSettings = new InstanceSettings();
    instanceSettings.timeUpdated = parseServerUtcDate(payload.timeUpdated);
    instanceSettings.instanceName = payload.instanceName;
    instanceSettings.copyrightOwner = payload.copyrightOwner;
    instanceSettings.mailGreeting = payload.mailGreeting;
    instanceSettings.logoImage = payload.logoImage
      ? File.deserialize(payload.logoImage)
      : null;
    instanceSettings.darkLogoImage = payload.darkLogoImage
      ? File.deserialize(payload.darkLogoImage)
      : null;
    instanceSettings.faviconImage = payload.faviconImage
      ? File.deserialize(payload.faviconImage)
      : null;
    instanceSettings.bgImage = payload.bgImage
      ? File.deserialize(payload.bgImage)
      : null;
    instanceSettings.arrowColor = payload.arrowColor;
    instanceSettings.arrowTextColor = payload.arrowTextColor;
    instanceSettings.arrowHighlightColor = payload.arrowHighlightColor;
    instanceSettings.arrowHighlightTextColor = payload.arrowHighlightTextColor;
    instanceSettings.barChartColor = payload.barChartColor;
    instanceSettings.barChartAccentColor = payload.barChartAccentColor;
    instanceSettings.darkBarChartColor = payload.darkBarChartColor;
    instanceSettings.darkBarChartAccentColor = payload.darkBarChartAccentColor;
    instanceSettings.matomoTrackerUrl = payload.matomoTrackerUrl;
    instanceSettings.matomoSiteId = payload.matomoSiteId;
    instanceSettings.condicasterApiKey = payload.condicasterApiKey ?? null;
    instanceSettings.condicasterEnabled = payload.condicasterEnabled === true;
    instanceSettings.mapBaseLayers = (payload.mapBaseLayers ?? [])
      .map(MapBaseLayer.deserialize)
      .filter((layer: MapBaseLayer) => layer.id.length > 0);
    instanceSettings.mapOverlays = (payload.mapOverlays ?? [])
      .map(MapOverlay.deserialize)
      .filter((layer: MapOverlay) => layer.id.length > 0);
    instanceSettings.maxFileSize = payload.maxFileSize;
    instanceSettings.maxImageSize = payload.maxImageSize;
    instanceSettings.sentryEnabled = payload.sentryEnabled;
    instanceSettings.sentryDsn = payload.sentryDsn;
    instanceSettings.gymMode = payload.gymMode;
    instanceSettings.landingPage = payload.landingPage ?? LandingPage.NEWS;
    instanceSettings.landingPageSlug = payload.landingPageSlug ?? null;
    instanceSettings.displayUserGrades = payload.displayUserGrades;
    instanceSettings.colorLinesByScale = payload.colorLinesByScale === true;
    instanceSettings.displayUserRatings = payload.displayUserRatings;
    instanceSettings.noClosedProjects = payload.noClosedProjects;
    instanceSettings.suggestionsEnabled = payload.suggestionsEnabled !== false;
    instanceSettings.moderatorGameEnabled =
      payload.moderatorGameEnabled === true;
    instanceSettings.videoUploadsEnabled = payload.videoUploadsEnabled === true;
    instanceSettings.softGating = payload.softGating === true;
    instanceSettings.skippedHierarchicalLayers =
      payload.skippedHierarchicalLayers;
    instanceSettings.faDefaultFormat = payload.faDefaultFormat;
    instanceSettings.defaultStartingPosition = payload.defaultStartingPosition;
    instanceSettings.rankingPastWeeks = payload.rankingPastWeeks;
    instanceSettings.language = payload.language;
    instanceSettings.timezone = payload.timezone ?? 'UTC';
    return instanceSettings;
  }

  public static serialize(instanceSettings: InstanceSettings): any {
    return {
      instanceName: instanceSettings.instanceName,
      copyrightOwner: instanceSettings.copyrightOwner,
      mailGreeting: instanceSettings.mailGreeting,
      logoImage: instanceSettings.logoImage
        ? instanceSettings.logoImage.id
        : null,
      darkLogoImage: instanceSettings.darkLogoImage
        ? instanceSettings.darkLogoImage.id
        : null,
      faviconImage: instanceSettings.faviconImage
        ? instanceSettings.faviconImage.id
        : null,
      bgImage: instanceSettings.bgImage ? instanceSettings.bgImage.id : null,
      arrowColor: instanceSettings.arrowColor,
      arrowTextColor: instanceSettings.arrowTextColor,
      arrowHighlightColor: instanceSettings.arrowHighlightColor,
      arrowHighlightTextColor: instanceSettings.arrowHighlightTextColor,
      barChartColor: instanceSettings.barChartColor,
      barChartAccentColor: instanceSettings.barChartAccentColor,
      darkBarChartColor: instanceSettings.darkBarChartColor,
      darkBarChartAccentColor: instanceSettings.darkBarChartAccentColor,
      matomoTrackerUrl: instanceSettings.matomoTrackerUrl,
      matomoSiteId: instanceSettings.matomoSiteId,
      condicasterApiKey: instanceSettings.condicasterApiKey,
      mapBaseLayers: (instanceSettings.mapBaseLayers ?? []).map(
        MapBaseLayer.serialize,
      ),
      mapOverlays: (instanceSettings.mapOverlays ?? []).map(
        MapOverlay.serialize,
      ),
      gymMode: instanceSettings.gymMode,
      landingPage: instanceSettings.landingPage,
      landingPageSlug: instanceSettings.landingPageSlug,
      displayUserGrades: instanceSettings.displayUserGrades,
      colorLinesByScale: instanceSettings.colorLinesByScale,
      displayUserRatings: instanceSettings.displayUserRatings,
      noClosedProjects: instanceSettings.noClosedProjects,
      suggestionsEnabled: instanceSettings.suggestionsEnabled,
      moderatorGameEnabled: instanceSettings.moderatorGameEnabled,
      videoUploadsEnabled: instanceSettings.videoUploadsEnabled,
      softGating: instanceSettings.softGating,
      skippedHierarchicalLayers: instanceSettings.skippedHierarchicalLayers,
      faDefaultFormat: instanceSettings.faDefaultFormat,
      defaultStartingPosition: instanceSettings.defaultStartingPosition,
      rankingPastWeeks: instanceSettings.rankingPastWeeks,
      language: instanceSettings.language,
      timezone: instanceSettings.timezone,
    };
  }

  public static serializeGeneralPatch(payload: {
    instanceName: string;
    copyrightOwner: string;
    mailGreeting: string;
    gymMode: boolean;
    landingPage: LandingPage;
    landingPageSlug: string | null;
    skippedHierarchicalLayers: number;
    displayUserGrades: boolean;
    displayUserRatings: boolean;
    noClosedProjects: boolean;
    suggestionsEnabled: boolean;
    moderatorGameEnabled: boolean;
    softGating: boolean;
    faDefaultFormat: FaDefaultFormat;
    defaultStartingPosition: StartingPosition;
    rankingPastWeeks: number | null;
    language: LanguageCode;
    timezone: string;
  }): InstanceSettingsPatch {
    return {
      ...payload,
      rankingPastWeeks: rankingPastWeeksFromForm(payload.rankingPastWeeks),
    };
  }

  public static serializeAppearancePatch(payload: {
    logoImage: File | null;
    darkLogoImage: File | null;
    faviconImage: File | null;
    bgImage: File | null;
    arrowColor: string;
    arrowTextColor: string;
    arrowHighlightColor: string;
    arrowHighlightTextColor: string;
    colorLinesByScale: boolean;
    barChartColor: string;
    barChartAccentColor: string;
    darkBarChartColor: string;
    darkBarChartAccentColor: string;
  }): InstanceSettingsPatch {
    return {
      logoImage: payload.logoImage ? payload.logoImage.id : null,
      darkLogoImage: payload.darkLogoImage ? payload.darkLogoImage.id : null,
      faviconImage: payload.faviconImage ? payload.faviconImage.id : null,
      bgImage: payload.bgImage ? payload.bgImage.id : null,
      arrowColor: payload.arrowColor,
      arrowTextColor: payload.arrowTextColor,
      arrowHighlightColor: payload.arrowHighlightColor,
      arrowHighlightTextColor: payload.arrowHighlightTextColor,
      colorLinesByScale: payload.colorLinesByScale,
      barChartColor: payload.barChartColor,
      barChartAccentColor: payload.barChartAccentColor,
      darkBarChartColor: payload.darkBarChartColor,
      darkBarChartAccentColor: payload.darkBarChartAccentColor,
    };
  }

  public static serializeStoragePatch(payload: {
    videoUploadsEnabled: boolean;
  }): InstanceSettingsPatch {
    return { videoUploadsEnabled: payload.videoUploadsEnabled };
  }

  public static serializeAnalyticsPatch(payload: {
    matomoTrackerUrl: string | null;
    matomoSiteId: string | null;
    condicasterApiKey: string | null;
  }): InstanceSettingsPatch {
    const key = payload.condicasterApiKey?.trim();
    return {
      matomoTrackerUrl: payload.matomoTrackerUrl,
      matomoSiteId: payload.matomoSiteId,
      condicasterApiKey: key ? key : null,
    };
  }

  public static serializeMapsPatch(payload: {
    mapBaseLayers: MapBaseLayer[];
    mapOverlays: MapOverlay[];
  }): InstanceSettingsPatch {
    return {
      mapBaseLayers: (payload.mapBaseLayers ?? []).map(MapBaseLayer.serialize),
      mapOverlays: (payload.mapOverlays ?? []).map(MapOverlay.serialize),
    };
  }
}
