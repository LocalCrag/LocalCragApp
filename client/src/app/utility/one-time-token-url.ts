/**
 * Mail links for account activation, password reset and email change carry a one-time token
 * in the URL fragment (`/reset-password#<token>`, `/change-email/cancel#<token>`). Mails sent by
 * older versions carry it as a path segment (`/change-email/<token>`), which is still accepted.
 * The token is taken out of the address before the app starts, so the router, Matomo and
 * Sentry only ever see the bare route.
 */
export const ONE_TIME_TOKEN_ROUTES = [
  'activate-account',
  'reset-password',
  'change-email/cancel',
  'change-email',
] as const;

export type OneTimeTokenRoute = (typeof ONE_TIME_TOKEN_ROUTES)[number];

export interface OneTimeTokenUrl {
  route: OneTimeTokenRoute;
  token: string;
  /** The same address without the token. */
  cleanPath: string;
}

export const FILTERED_TOKEN = '[Filtered]';

const ROUTE_ALTERNATION = ONE_TIME_TOKEN_ROUTES.map((route) =>
  route.replace('/', '\\/'),
).join('|');

const LANDING_PATH = new RegExp(
  `^\\/(${ROUTE_ALTERNATION})(?:\\/([^/]+))?\\/?$`,
);

/**
 * Matches a token after one of the routes, anywhere in a string (the router's error messages
 * name the route without a leading slash). `activate-account/details`
 * is an API endpoint and `change-email/cancel` a route, so neither is taken for a token.
 */
const TOKEN_IN_TEXT = new RegExp(
  `(^|[^\\w-])(${ROUTE_ALTERNATION})(\\/|#|%23)(?!(?:details|cancel)(?:[/?#]|$))[^/?#&\\s"'<>]+`,
  'gi',
);

const pendingTokens = new Map<OneTimeTokenRoute, string>();

function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * Finds a one-time token in a landing address. Returns null if the address is not one
 * of the token routes or carries no token.
 */
export function parseOneTimeTokenUrl(
  pathname: string,
  hash: string,
): OneTimeTokenUrl | null {
  const match = LANDING_PATH.exec(pathname);
  if (!match) {
    return null;
  }
  const route = match[1] as OneTimeTokenRoute;
  const token = decode(match[2] || hash.replace(/^#/, ''));
  if (!token) {
    return null;
  }
  return { route, token, cleanPath: `/${route}` };
}

/**
 * Moves a one-time token from the address bar into memory and replaces the history entry.
 * Must run before the app is bootstrapped, because the trackers start during bootstrap
 * and read the address then.
 */
export function captureOneTimeTokenFromLocation(
  location: Pick<Location, 'pathname' | 'hash' | 'search'> = window.location,
  history: Pick<History, 'replaceState' | 'state'> = window.history,
): void {
  const parsed = parseOneTimeTokenUrl(location.pathname, location.hash);
  if (!parsed) {
    return;
  }
  pendingTokens.set(parsed.route, parsed.token);
  history.replaceState(history.state, '', parsed.cleanPath + location.search);
}

/**
 * Returns the token captured for a route and forgets it.
 */
export function takeOneTimeToken(route: OneTimeTokenRoute): string {
  const token = pendingTokens.get(route) ?? '';
  pendingTokens.delete(route);
  return token;
}

/**
 * Replaces one-time tokens in an address or in any text that contains one.
 */
export function scrubOneTimeTokens(text: string): string {
  return text.replace(TOKEN_IN_TEXT, `$1$2$3${FILTERED_TOKEN}`);
}

/**
 * Scrubs every string inside a Sentry payload in place and returns the payload.
 * The browser's navigation timing entry keeps the original landing address, and Sentry copies
 * it into span names and replay events, so the payloads are scrubbed as well.
 */
export function scrubOneTimeTokensDeep<T>(payload: T): T {
  return scrubValue(payload, new WeakSet()) as T;
}

function scrubValue(value: unknown, seen: WeakSet<object>): unknown {
  if (typeof value === 'string') {
    return scrubOneTimeTokens(value);
  }
  if (value === null || typeof value !== 'object' || seen.has(value)) {
    return value;
  }
  seen.add(value);
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      value[i] = scrubValue(value[i], seen);
    }
    return value;
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    return value;
  }
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    record[key] = scrubValue(record[key], seen);
  }
  return value;
}
