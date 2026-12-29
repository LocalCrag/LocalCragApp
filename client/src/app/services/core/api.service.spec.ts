import { environment } from '../../../environments/environment';
import { LineType } from '../../enums/line-type';
import { ApiService } from './api.service';

/**
 * Rule paths under `/api/` registered by the server (`server/src/api.py`), with
 * every `<converter:name>` segment written as `*`. Regenerate from
 * `create_app().url_map` when routes are added or removed.
 */
const SERVER_ROUTES: string[] = [
  'account',
  'account/app-alert-dismissals',
  'account/change-email',
  'account/change-email/cancel',
  'account/delete-own-user',
  'account/notifications',
  'account/notifications/*',
  'account/notifications/*/dismiss',
  'account/notifications/count',
  'account/notifications/dismiss-all',
  'account/password',
  'account/recent-searches',
  'account/release-notes/*',
  'account/rules-read-status',
  'account/sessions',
  'account/sessions/*',
  'account/sessions/end-others',
  'account/settings',
  'account/two-factor/email',
  'account/two-factor/email/confirm',
  'account/two-factor/step-up/email',
  'account/two-factor/totp',
  'account/two-factor/totp/confirm',
  'activate-account',
  'activate-account/details',
  'admin-messages',
  'admin-messages/*',
  'app-alerts',
  'app-alerts/*',
  'app-alerts/manage',
  'archive',
  'areas/*',
  'areas/*/batch-create',
  'areas/*/closure-state',
  'areas/*/grades',
  'areas/*/lines',
  'areas/*/move',
  'areas/*/topo-images',
  'areas/*/topo-images/update-order',
  'areas/find-by-name',
  'ascents',
  'ascents/*',
  'ascents/*/clear-fa',
  'ascents/*/videos',
  'change-password',
  'comments',
  'comments/*',
  'condicaster/conditions/*/*',
  'condicaster/crags',
  'condicaster/quota',
  'crags',
  'crags/*',
  'crags/*/closure-state',
  'crags/*/grades',
  'crags/*/season',
  'crags/*/sectors',
  'crags/*/sectors/update-order',
  'crags/find-by-name',
  'crags/update-order',
  'files/*',
  'files/*/transform',
  'forgot-password',
  'gallery',
  'gallery/*',
  'health',
  'history',
  'instance-settings',
  'instance-settings/storage',
  'instance-settings/tracker-script-source',
  'is-todo',
  'line-paths/*',
  'lines',
  'lines/*',
  'lines/*/closure-state',
  'lines/*/line-paths/update-order',
  'lines/*/move',
  'lines/*/publish',
  'lines/*/reject',
  'lines/*/videos',
  'lines/*/videos/*',
  'lines/find-by-name',
  'lines/for-line-editor/*',
  'login',
  'login/two-factor',
  'login/two-factor/email',
  'logout',
  'maps/markers',
  'me',
  'mentions/*/*',
  'menu-items',
  'menu-items/*',
  'menu-items/crag-menu-structure',
  'menu-items/update-order-bottom',
  'menu-items/update-order-top',
  'menu-pages',
  'menu-pages/*',
  'moderator-tasks',
  'moderator-tasks/*',
  'moderator-tasks/*/toggle-complete',
  'passkeys',
  'passkeys/*',
  'passkeys/login/options',
  'passkeys/login/verify',
  'passkeys/register/options',
  'passkeys/register/verify',
  'passkeys/signup/options',
  'passkeys/signup/verify',
  'posts',
  'posts/*',
  'ranking',
  'rating-controversies',
  'rating-controversies/*',
  'rating-controversies/reset',
  'reactions/*/*',
  'region',
  'region/grades',
  'resend-activation',
  'reset-password',
  'rock-explorer/creators',
  'rock-explorer/features',
  'rock-explorer/features.geojson',
  'rock-explorer/features/*',
  'rock-explorer/features/*/clone',
  'scales',
  'scales/*/*',
  'scales/*/*/default',
  'search/*',
  'sectors/*',
  'sectors/*/areas',
  'sectors/*/areas/update-order',
  'sectors/*/closure-state',
  'sectors/*/grades',
  'sectors/*/move',
  'sectors/find-by-name',
  'session-check',
  'statistics/completion',
  'statistics/instance',
  'statistics/topo/*',
  'statistics/topo/*/*',
  'suggestions',
  'ticks',
  'todos',
  'todos/*',
  'todos/*/update-priority',
  'topo-images/*',
  'topo-images/*/line-paths',
  'topo-images/*/line-paths/update-order',
  'topo-images/*/move',
  'topo-images/*/publish',
  'topo-images/*/reject',
  'topo-quality',
  'topo-quality/crags/*',
  'topo-quality/crags/*/sectors/*',
  'topo-quality/crags/*/sectors/*/areas/*',
  'topo-quality/history',
  'topo-quality/points-history',
  'topo-quality/ranking',
  'topo-quality/region',
  'topo-quality/restart',
  'upload',
  'users',
  'users/*',
  'users/*/authenticator',
  'users/*/grades',
  'users/*/promote',
  'users/*/resend-user-create-mail',
  'users/*/statistics',
  'users/*/suggestion-permission',
  'users/moderators',
  'utils/sentry-test',
];

type Builder = (...args: unknown[]) => string;

function builders(api: ApiService): [string, Builder][] {
  const result: [string, Builder][] = [];
  for (const [group, value] of Object.entries(api)) {
    if (!value || typeof value !== 'object') {
      continue;
    }
    for (const [name, fn] of Object.entries(value)) {
      if (typeof fn === 'function') {
        result.push([`${group}.${name}`, fn as Builder]);
      }
    }
  }
  return result;
}

const routePatterns = SERVER_ROUTES.map(
  (route) =>
    new RegExp(
      '^' +
        route
          .split('*')
          .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
          .join('[^/]+') +
        '$',
    ),
);

describe('ApiService', () => {
  const api = new ApiService();
  const prefix = `${environment.apiHost}/api/`;

  it('prefixes every URL with the API host', () => {
    for (const [name, build] of builders(api)) {
      const args = Array.from({ length: build.length }, () => 'x');
      expect(build(...args).startsWith(prefix), name).toBe(true);
    }
  });

  it('only builds URLs the server routes', () => {
    const all = builders(api);
    expect(all.length).toBeGreaterThan(200);
    const unmatched = all
      .map(([name, build]) => {
        const args = Array.from({ length: build.length }, () => 'x');
        return [name, build(...args).slice(prefix.length)] as const;
      })
      .filter(([, path]) => !routePatterns.some((p) => p.test(path)));
    expect(unmatched).toEqual([]);
  });

  it('encodes free-text path segments', () => {
    expect(api.search.search('50/50 #1?')).toBe(
      `${prefix}search/50%2F50%20%231%3F`,
    );
    expect(api.mentions.get('a/b', 'c d')).toBe(
      `${prefix}mentions/a%2Fb/c%20d`,
    );
    expect(api.account.endSession('a/b')).toBe(
      `${prefix}account/sessions/a%2Fb`,
    );
    expect(api.scales.get(LineType.BOULDER, 'Font / FB')).toBe(
      `${prefix}scales/BOULDER/Font%20%2F%20FB`,
    );
    expect(api.scales.setDefault(LineType.SPORT, 'UIAA')).toBe(
      `${prefix}scales/SPORT/UIAA/default`,
    );
  });

  it('builds scoped and unscoped topo statistics URLs', () => {
    expect(api.statistics.topo('crag')).toBe(`${prefix}statistics/topo/crag`);
    expect(api.statistics.topo('crag', 'frankenjura')).toBe(
      `${prefix}statistics/topo/crag/frankenjura`,
    );
  });

  it('builds topo quality detail URLs per level', () => {
    const slugs = { cragSlug: 'c', sectorSlug: 's', areaSlug: 'a' };
    expect(api.topoQuality.detail('region', slugs)).toBe(
      `${prefix}topo-quality/region`,
    );
    expect(api.topoQuality.detail('crag', slugs)).toBe(
      `${prefix}topo-quality/crags/c`,
    );
    expect(api.topoQuality.detail('sector', slugs)).toBe(
      `${prefix}topo-quality/crags/c/sectors/s`,
    );
    expect(api.topoQuality.detail('area', slugs)).toBe(
      `${prefix}topo-quality/crags/c/sectors/s/areas/a`,
    );
  });
});
