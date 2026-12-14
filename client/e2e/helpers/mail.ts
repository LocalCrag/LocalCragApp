import fs from 'fs';

/**
 * The e2e API prints mails instead of sending them.
 * CI writes /tmp/localcrag-e2e-api.log and the local runner writes
 * /tmp/localcrag-e2e-server.log. Override with E2E_SERVER_LOG.
 */
const LOG_CANDIDATES = [
  process.env.E2E_SERVER_LOG,
  '/tmp/localcrag-e2e-api.log',
  '/tmp/localcrag-e2e-server.log',
].filter((path): path is string => !!path);

export function mailLogOffset(): number {
  return fs.statSync(mailLogPath()).size;
}

/**
 * Returns the newest logged mail whose body contains marker.
 * Marker should be unique to that recipient, such as the address or full name.
 */
export async function waitForMailContaining(
  after: number,
  marker: string,
  also?: string,
): Promise<string> {
  const path = mailLogPath();
  const started = Date.now();
  while (Date.now() - started < 20_000) {
    const chunk = fs.readFileSync(path, 'utf8').slice(after);
    const parts = chunk.split('--- Mail (with markup) ---');
    const hit = [...parts]
      .reverse()
      .find((part) => part.includes(marker) && (!also || part.includes(also)));
    if (hit) {
      return hit;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`No mail containing "${marker}" in ${path}`);
}

export function mailPassword(body: string): string {
  const match = body.match(
    /background-color: #eee; padding: 0 \.3em">([^<]*)</,
  );
  if (!match) {
    throw new Error('Account mail has no password');
  }
  return decodeHtml(match[1]);
}

export function mailPath(body: string, route: string): string {
  const match = body.match(new RegExp(`${route}(?:/|#)([0-9a-fA-F-]{36})`));
  if (!match) {
    throw new Error(`Mail has no ${route} link`);
  }
  const separator = body.includes(`${route}#${match[1]}`) ? '#' : '/';
  return `/${route}${separator}${match[1]}`;
}

export function mailCode(body: string): string {
  const match = body.match(/align="left">\s*(\d{6})\s*<\/p>/);
  if (!match) {
    throw new Error('Mail has no six-digit code');
  }
  return match[1];
}

function mailLogPath(): string {
  const found = LOG_CANDIDATES.find((path) => fs.existsSync(path));
  if (!found) {
    throw new Error(
      `No e2e API log. Expected one of: ${LOG_CANDIDATES.join(', ')}`,
    );
  }
  return found;
}

function decodeHtml(value: string): string {
  return value
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}
