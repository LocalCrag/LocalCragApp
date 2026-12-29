import { Injectable } from '@angular/core';
import { environment } from '../../../environments/environment';
import { LineType } from '../../enums/line-type';

/**
 * Simple container service holding api route definitions.
 */
@Injectable({
  providedIn: 'root',
})
export class ApiService {
  public auth = {
    login: (): string => `${this.apiHost}login`,
    loginTwoFactor: (): string => `${this.apiHost}login/two-factor`,
    loginTwoFactorEmail: (): string => `${this.apiHost}login/two-factor/email`,
    logout: (): string => `${this.apiHost}logout`,
    me: (): string => `${this.apiHost}me`,
    forgotPassword: (): string => `${this.apiHost}forgot-password`,
    resendActivation: (): string => `${this.apiHost}resend-activation`,
    resetPassword: (): string => `${this.apiHost}reset-password`,
    activateAccount: (): string => `${this.apiHost}activate-account`,
    activationDetails: (): string => `${this.apiHost}activate-account/details`,
    changePassword: (): string => `${this.apiHost}change-password`,
    passkeyLoginOptions: (): string => `${this.apiHost}passkeys/login/options`,
    passkeyLoginVerify: (): string => `${this.apiHost}passkeys/login/verify`,
    passkeyRegisterOptions: (): string =>
      `${this.apiHost}passkeys/register/options`,
    passkeyRegisterVerify: (): string =>
      `${this.apiHost}passkeys/register/verify`,
    passkeys: (): string => `${this.apiHost}passkeys`,
    passkey: (id: string): string => `${this.apiHost}passkeys/${id}`,
    passkeySignupOptions: (): string =>
      `${this.apiHost}passkeys/signup/options`,
    passkeySignupVerify: (): string => `${this.apiHost}passkeys/signup/verify`,
  };

  public instanceSettings = {
    getDetail: (): string => `${this.apiHost}instance-settings`,
    update: (): string => `${this.apiHost}instance-settings`,
    storage: (): string => `${this.apiHost}instance-settings/storage`,
  };

  public account = {
    update: (): string => `${this.apiHost}account`,
    changeEmail: (): string => `${this.apiHost}account/change-email`,
    cancelEmailChange: (): string =>
      `${this.apiHost}account/change-email/cancel`,
    removePassword: (): string => `${this.apiHost}account/password`,
    totp: (): string => `${this.apiHost}account/two-factor/totp`,
    totpConfirm: (): string => `${this.apiHost}account/two-factor/totp/confirm`,
    emailTwoFactor: (): string => `${this.apiHost}account/two-factor/email`,
    emailTwoFactorConfirm: (): string =>
      `${this.apiHost}account/two-factor/email/confirm`,
    stepUpEmailCode: (): string =>
      `${this.apiHost}account/two-factor/step-up/email`,
    deleteOwnUser: (): string => `${this.apiHost}account/delete-own-user`,
    endOtherSessions: (): string =>
      `${this.apiHost}account/sessions/end-others`,
    getSessions: (): string => `${this.apiHost}account/sessions`,
    endSession: (id: string): string =>
      `${this.apiHost}account/sessions/${encodeURIComponent(id)}`,
    getSettings: (): string => `${this.apiHost}account/settings`,
    updateSettings: (): string => `${this.apiHost}account/settings`,
    getRecentSearches: (): string => `${this.apiHost}account/recent-searches`,
    createRecentSearch: (): string => `${this.apiHost}account/recent-searches`,
    getNotifications: (): string => `${this.apiHost}account/notifications`,
    getNotification: (id: string): string =>
      `${this.apiHost}account/notifications/${id}`,
    getNotificationsCount: (): string =>
      `${this.apiHost}account/notifications/count`,
    dismissNotification: (id: string): string =>
      `${this.apiHost}account/notifications/${id}/dismiss`,
    dismissAllNotifications: (): string =>
      `${this.apiHost}account/notifications/dismiss-all`,
    releaseNoteBundle: (bundleId: string): string =>
      `${this.apiHost}account/release-notes/${bundleId}`,
    getRulesReadStatus: (): string =>
      `${this.apiHost}account/rules-read-status`,
    markRulesRead: (): string => `${this.apiHost}account/rules-read-status`,
    markAppAlertDismissed: (): string =>
      `${this.apiHost}account/app-alert-dismissals`,
  };

  public statistics = {
    completion: (): string => `${this.apiHost}statistics/completion`,
    instance: (): string => `${this.apiHost}statistics/instance`,
    topo: (objectType: string, slug?: string): string =>
      slug
        ? `${this.apiHost}statistics/topo/${objectType}/${slug}`
        : `${this.apiHost}statistics/topo/${objectType}`,
  };

  public search = {
    search: (query: string): string =>
      `${this.apiHost}search/${encodeURIComponent(query)}`,
  };

  public mentions = {
    get: (type: string, id: string): string =>
      `${this.apiHost}mentions/${encodeURIComponent(type)}/${encodeURIComponent(id)}`,
  };

  public history = {
    getList: (): string => `${this.apiHost}history`,
  };

  public maps = {
    getMarkers: (): string => `${this.apiHost}maps/markers`,
  };

  public condicaster = {
    getConditions: (level: string, slug: string): string =>
      `${this.apiHost}condicaster/conditions/${level}/${slug}`,
    searchCrags: (): string => `${this.apiHost}condicaster/crags`,
    getQuota: (): string => `${this.apiHost}condicaster/quota`,
  };

  public gallery = {
    getDetail: (id: string): string => `${this.apiHost}gallery/${id}`,
    create: (): string => `${this.apiHost}gallery`,
    update: (id: string): string => `${this.apiHost}gallery/${id}`,
    delete: (id: string): string => `${this.apiHost}gallery/${id}`,
    getList: (): string => `${this.apiHost}gallery`,
  };

  public ticks = {
    getList: (): string => `${this.apiHost}ticks`,
  };

  public isTodo = {
    getList: (): string => `${this.apiHost}is-todo`,
  };

  public archive = {
    setArchived: (): string => `${this.apiHost}archive`,
  };

  public users = {
    register: (): string => `${this.apiHost}users`,
    getList: (): string => `${this.apiHost}users`,
    getModerators: (): string => `${this.apiHost}users/moderators`,
    getDetail: (slug: string): string => `${this.apiHost}users/${slug}`,
    resendUserCreateMail: (id: string): string =>
      `${this.apiHost}users/${id}/resend-user-create-mail`,
    delete: (id: string): string => `${this.apiHost}users/${id}`,
    promoteUser: (id: string): string => `${this.apiHost}users/${id}/promote`,
    clearAuthenticator: (id: string): string =>
      `${this.apiHost}users/${id}/authenticator`,
    setSuggestionsEnabled: (id: string): string =>
      `${this.apiHost}users/${id}/suggestion-permission`,
    getGrades: (slug: string): string => `${this.apiHost}users/${slug}/grades`,
    getStatistics: (slug: string): string =>
      `${this.apiHost}users/${slug}/statistics`,
  };

  public moderatorTasks = {
    getList: (): string => `${this.apiHost}moderator-tasks`,
    getDetail: (id: string): string => `${this.apiHost}moderator-tasks/${id}`,
    create: (): string => `${this.apiHost}moderator-tasks`,
    update: (id: string): string => `${this.apiHost}moderator-tasks/${id}`,
    delete: (id: string): string => `${this.apiHost}moderator-tasks/${id}`,
    toggleComplete: (id: string): string =>
      `${this.apiHost}moderator-tasks/${id}/toggle-complete`,
  };

  public todos = {
    create: (): string => `${this.apiHost}todos`,
    getList: (): string => `${this.apiHost}todos`,
    delete: (id: string): string => `${this.apiHost}todos/${id}`,
    updatePriority: (id: string): string =>
      `${this.apiHost}todos/${id}/update-priority`,
  };

  public posts = {
    create: (): string => `${this.apiHost}posts`,
    getList: (): string => `${this.apiHost}posts`,
    getDetail: (slug: string): string => `${this.apiHost}posts/${slug}`,
    delete: (slug: string): string => `${this.apiHost}posts/${slug}`,
    update: (slug: string): string => `${this.apiHost}posts/${slug}`,
  };

  public menuPages = {
    create: (): string => `${this.apiHost}menu-pages`,
    getList: (): string => `${this.apiHost}menu-pages`,
    getDetail: (slug: string): string => `${this.apiHost}menu-pages/${slug}`,
    delete: (slug: string): string => `${this.apiHost}menu-pages/${slug}`,
    update: (slug: string): string => `${this.apiHost}menu-pages/${slug}`,
  };

  public appAlerts = {
    create: (): string => `${this.apiHost}app-alerts`,
    getList: (): string => `${this.apiHost}app-alerts`,
    getManageList: (): string => `${this.apiHost}app-alerts/manage`,
    getDetail: (id: string): string => `${this.apiHost}app-alerts/${id}`,
    delete: (id: string): string => `${this.apiHost}app-alerts/${id}`,
    update: (id: string): string => `${this.apiHost}app-alerts/${id}`,
  };

  public adminMessages = {
    create: (): string => `${this.apiHost}admin-messages`,
    getList: (): string => `${this.apiHost}admin-messages`,
    getDetail: (id: string): string => `${this.apiHost}admin-messages/${id}`,
    delete: (id: string): string => `${this.apiHost}admin-messages/${id}`,
    update: (id: string): string => `${this.apiHost}admin-messages/${id}`,
  };

  public menuItems = {
    create: (): string => `${this.apiHost}menu-items`,
    getList: (): string => `${this.apiHost}menu-items`,
    getDetail: (id: string): string => `${this.apiHost}menu-items/${id}`,
    delete: (id: string): string => `${this.apiHost}menu-items/${id}`,
    update: (id: string): string => `${this.apiHost}menu-items/${id}`,
    updateOrderTop: (): string => `${this.apiHost}menu-items/update-order-top`,
    updateOrderBottom: (): string =>
      `${this.apiHost}menu-items/update-order-bottom`,
    getCragMenuStructure: (): string =>
      `${this.apiHost}menu-items/crag-menu-structure`,
  };

  public region = {
    getDetail: (): string => `${this.apiHost}region`,
    update: (): string => `${this.apiHost}region`,
    getGrades: (): string => `${this.apiHost}region/grades`,
  };

  public crags = {
    create: (): string => `${this.apiHost}crags`,
    getList: (): string => `${this.apiHost}crags`,
    getDetail: (slug: string): string => `${this.apiHost}crags/${slug}`,
    getClosureState: (slug: string): string =>
      `${this.apiHost}crags/${slug}/closure-state`,
    delete: (slug: string): string => `${this.apiHost}crags/${slug}`,
    update: (slug: string): string => `${this.apiHost}crags/${slug}`,
    getGrades: (slug: string): string => `${this.apiHost}crags/${slug}/grades`,
    updateOrder: (): string => `${this.apiHost}crags/update-order`,
    findByName: (): string => `${this.apiHost}crags/find-by-name`,
  };

  public sectors = {
    create: (cragSlug: string): string =>
      `${this.apiHost}crags/${cragSlug}/sectors`,
    getList: (cragSlug: string): string =>
      `${this.apiHost}crags/${cragSlug}/sectors`,
    getDetail: (slug: string): string => `${this.apiHost}sectors/${slug}`,
    getClosureState: (slug: string): string =>
      `${this.apiHost}sectors/${slug}/closure-state`,
    delete: (slug: string): string => `${this.apiHost}sectors/${slug}`,
    update: (slug: string): string => `${this.apiHost}sectors/${slug}`,
    getGrades: (slug: string): string =>
      `${this.apiHost}sectors/${slug}/grades`,
    updateOrder: (cragSlug: string): string =>
      `${this.apiHost}crags/${cragSlug}/sectors/update-order`,
    getSeason: (cragSlug: string): string =>
      `${this.apiHost}crags/${cragSlug}/season`,
    move: (slug: string): string => `${this.apiHost}sectors/${slug}/move`,
    findByName: (): string => `${this.apiHost}sectors/find-by-name`,
  };

  public areas = {
    create: (sectorSlug: string): string =>
      `${this.apiHost}sectors/${sectorSlug}/areas`,
    getList: (sectorSlug: string): string =>
      `${this.apiHost}sectors/${sectorSlug}/areas`,
    getDetail: (slug: string): string => `${this.apiHost}areas/${slug}`,
    getClosureState: (slug: string): string =>
      `${this.apiHost}areas/${slug}/closure-state`,
    delete: (slug: string): string => `${this.apiHost}areas/${slug}`,
    update: (slug: string): string => `${this.apiHost}areas/${slug}`,
    getGrades: (slug: string): string => `${this.apiHost}areas/${slug}/grades`,
    updateOrder: (sectorSlug: string): string =>
      `${this.apiHost}sectors/${sectorSlug}/areas/update-order`,
    batchCreate: (slug: string): string =>
      `${this.apiHost}areas/${slug}/batch-create`,
    move: (slug: string): string => `${this.apiHost}areas/${slug}/move`,
    findByName: (): string => `${this.apiHost}areas/find-by-name`,
  };

  public ascents = {
    create: (): string => `${this.apiHost}ascents`,
    update: (id: string): string => `${this.apiHost}ascents/${id}`,
    updateVideos: (id: string): string => `${this.apiHost}ascents/${id}/videos`,
    clearFa: (id: string): string => `${this.apiHost}ascents/${id}/clear-fa`,
    delete: (id: string): string => `${this.apiHost}ascents/${id}`,
    getList: (): string => `${this.apiHost}ascents`,
  };

  public suggestions = {
    getList: (): string => `${this.apiHost}suggestions`,
  };

  public ranking = {
    getList: (): string => `${this.apiHost}ranking`,
  };

  public topoImages = {
    add: (areaSlug: string): string =>
      `${this.apiHost}areas/${areaSlug}/topo-images`,
    getList: (areaSlug: string): string =>
      `${this.apiHost}areas/${areaSlug}/topo-images`,
    getDetail: (id: string): string => `${this.apiHost}topo-images/${id}`,
    delete: (id: string): string => `${this.apiHost}topo-images/${id}`,
    update: (id: string): string => `${this.apiHost}topo-images/${id}`,
    publish: (id: string): string => `${this.apiHost}topo-images/${id}/publish`,
    reject: (id: string): string => `${this.apiHost}topo-images/${id}/reject`,
    updateOrder: (areaSlug: string): string =>
      `${this.apiHost}areas/${areaSlug}/topo-images/update-order`,
    move: (id: string): string => `${this.apiHost}topo-images/${id}/move`,
  };

  public linePaths = {
    sync: (topoImageId: string): string =>
      `${this.apiHost}topo-images/${topoImageId}/line-paths`,
    updateOrder: (topoImageId: string): string =>
      `${this.apiHost}topo-images/${topoImageId}/line-paths/update-order`,
    updateOrderForLines: (lineSlug: string): string =>
      `${this.apiHost}lines/${lineSlug}/line-paths/update-order`,
    delete: (id: string): string => `${this.apiHost}line-paths/${id}`,
  };

  public lines = {
    create: (areaSlug: string): string =>
      `${this.apiHost}areas/${areaSlug}/lines`,
    getList: (): string => `${this.apiHost}lines`,
    getListForLineEditor: (areaSlug: string): string =>
      `${this.apiHost}lines/for-line-editor/${areaSlug}`,
    getDetail: (slug: string): string => `${this.apiHost}lines/${slug}`,
    publish: (slug: string): string => `${this.apiHost}lines/${slug}/publish`,
    reject: (slug: string): string => `${this.apiHost}lines/${slug}/reject`,
    getClosureState: (slug: string): string =>
      `${this.apiHost}lines/${slug}/closure-state`,
    delete: (slug: string): string => `${this.apiHost}lines/${slug}`,
    update: (slug: string): string => `${this.apiHost}lines/${slug}`,
    addVideo: (slug: string): string => `${this.apiHost}lines/${slug}/videos`,
    video: (slug: string, videoId: string): string =>
      `${this.apiHost}lines/${slug}/videos/${videoId}`,
    move: (id: string): string => `${this.apiHost}lines/${id}/move`,
    findByName: (): string => `${this.apiHost}lines/find-by-name`,
  };

  public uploader = {
    uploadFile: (): string => `${this.apiHost}upload`,
  };

  public files = {
    update: (id: string): string => `${this.apiHost}files/${id}`,
    transform: (id: string): string => `${this.apiHost}files/${id}/transform`,
  };

  public scales = {
    get: (lineType: LineType, name: string) =>
      `${this.apiHost}scales/${lineType}/${encodeURIComponent(name)}`,
    getList: () => `${this.apiHost}scales`,
    create: () => `${this.apiHost}scales`,
    update: (lineType: LineType, name: string) =>
      `${this.apiHost}scales/${lineType}/${encodeURIComponent(name)}`,
    delete: (lineType: LineType, name: string) =>
      `${this.apiHost}scales/${lineType}/${encodeURIComponent(name)}`,
    setDefault: (lineType: LineType, name: string) =>
      `${this.apiHost}scales/${lineType}/${encodeURIComponent(name)}/default`,
  };

  // Comments API
  public comments = {
    getList: (): string => `${this.apiHost}comments`,
    create: (): string => `${this.apiHost}comments`,
    update: (id: string): string => `${this.apiHost}comments/${id}`,
    delete: (id: string): string => `${this.apiHost}comments/${id}`,
  };

  // Reactions API
  public reactions = {
    create: (targetType: string, targetId: string): string =>
      `${this.apiHost}reactions/${targetType}/${targetId}`,
    update: (targetType: string, targetId: string): string =>
      `${this.apiHost}reactions/${targetType}/${targetId}`,
    delete: (targetType: string, targetId: string): string =>
      `${this.apiHost}reactions/${targetType}/${targetId}`,
  };

  public topoQuality = {
    tree: (): string => `${this.apiHost}topo-quality`,
    ranking: (): string => `${this.apiHost}topo-quality/ranking`,
    history: (): string => `${this.apiHost}topo-quality/history`,
    pointsHistory: (): string => `${this.apiHost}topo-quality/points-history`,
    restart: (): string => `${this.apiHost}topo-quality/restart`,
    detail: (
      level: string,
      slugs: { cragSlug?: string; sectorSlug?: string; areaSlug?: string },
    ): string => {
      if (level === 'crag') {
        return `${this.apiHost}topo-quality/crags/${slugs.cragSlug}`;
      }
      if (level === 'sector') {
        return `${this.apiHost}topo-quality/crags/${slugs.cragSlug}/sectors/${slugs.sectorSlug}`;
      }
      if (level === 'area') {
        return `${this.apiHost}topo-quality/crags/${slugs.cragSlug}/sectors/${slugs.sectorSlug}/areas/${slugs.areaSlug}`;
      }
      return `${this.apiHost}topo-quality/region`;
    },
  };

  public ratingControversies = {
    list: (): string => `${this.apiHost}rating-controversies`,
    dismiss: (lineId: string): string =>
      `${this.apiHost}rating-controversies/${lineId}`,
    reset: (): string => `${this.apiHost}rating-controversies/reset`,
  };

  public health = {
    check: (): string => `${this.apiHost}health`,
  };

  public rockExplorer = {
    getFeaturesGeoJSON: (): string =>
      `${this.apiHost}rock-explorer/features.geojson`,
    getFeatures: (): string => `${this.apiHost}rock-explorer/features`,
    getFeature: (id: string): string =>
      `${this.apiHost}rock-explorer/features/${id}`,
    createFeature: (): string => `${this.apiHost}rock-explorer/features`,
    updateFeature: (id: string): string =>
      `${this.apiHost}rock-explorer/features/${id}`,
    deleteFeature: (id: string): string =>
      `${this.apiHost}rock-explorer/features/${id}`,
    cloneFeature: (id: string): string =>
      `${this.apiHost}rock-explorer/features/${id}/clone`,
    searchCreators: (): string => `${this.apiHost}rock-explorer/creators`,
  };

  private apiHost = `${environment.apiHost}/api/`;
}
