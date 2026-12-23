import DOMPurify from 'dompurify';

/**
 * Allowlist for stored editor HTML before it is rendered with [innerHTML].
 *
 * The server applies the same rules before it saves (server/src/util/suggestion_html.py).
 * This is the second layer, for rows stored before that and for any server-side gap.
 * Keep the two lists aligned.
 *
 * Angular's own sanitizer cannot be used here: it drops inline styles, mention
 * buttons and the provider frames that the editor produces.
 */

const ALLOWED_TAGS = [
  'p',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'span',
  'ul',
  'ol',
  'li',
  'blockquote',
  'br',
  'a',
  'img',
  'iframe',
  'video',
  'button',
];

const ALLOWED_ATTR = [
  'class',
  'style',
  'href',
  'src',
  'alt',
  'width',
  'controls',
  'playsinline',
  'allow',
  'allowfullscreen',
  'sandbox',
  'type',
  'data-mention-type',
  'data-mention-id',
];

const ALLOWED_CLASSES = new Set([
  'lc-wysiwyg-link',
  'lc-mention',
  'lc-wysiwyg-bold',
  'lc-wysiwyg-italic',
  'lc-wysiwyg-underline',
  'lc-wysiwyg-li',
  'lc-wysiwyg-ol',
  'lc-wysiwyg-ul',
]);

const MENTION_TYPES = new Set([
  'line',
  'area',
  'sector',
  'crag',
  'user',
  'rock_explorer_feature',
]);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const COLOR =
  /^(?:#[0-9a-f]{3,8}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(?:0|1|0?\.\d+)\s*\)|[a-z]{3,20})$/i;
const ALIGN = new Set(['left', 'right', 'center', 'justify', 'start', 'end']);
const WIDTH = /^(?:\d{1,4}px|100%)$/i;
const TEXT_TAGS = new Set([
  'p',
  'span',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'a',
  'li',
]);
const MEDIA_TAGS = new Set(['img', 'iframe', 'video']);

/** Hosts of the iframe src the server rebuilds in util/videos.py `embed_src_for_url`. */
const EMBED_HOSTS = new Set([
  'www.youtube-nocookie.com',
  'player.vimeo.com',
  'www.instagram.com',
]);
/** Matches `_IFRAME_SANDBOX` in server/src/util/suggestion_html.py. */
export const IFRAME_SANDBOX =
  'allow-scripts allow-same-origin allow-popups allow-presentation';

/** True for an https iframe src on one of the hosts the server keeps. */
export function isAllowedEmbedSrc(src: string | null | undefined): boolean {
  if (!src) {
    return false;
  }
  const url = parseUrl(src.trim());
  return !!url && url.protocol === 'https:' && EMBED_HOSTS.has(url.hostname);
}

const purifier = DOMPurify();

purifier.addHook('uponSanitizeAttribute', (node, data) => {
  const tag = node.nodeName.toLowerCase();
  const value = data.attrValue;
  const keep = filterAttribute(tag, data.attrName, value);
  if (keep === null) {
    data.keepAttr = false;
    return;
  }
  data.attrValue = keep;
  // The URLs are checked above; DOMPurify's own URI check would reject relative paths.
  if (data.attrName === 'href' || data.attrName === 'src') {
    data.forceKeepAttr = true;
  }
});

purifier.addHook('afterSanitizeAttributes', (node) => {
  const tag = node.nodeName.toLowerCase();
  if (tag === 'iframe') {
    if (!node.getAttribute('src')) {
      node.remove();
      return;
    }
    node.setAttribute('sandbox', IFRAME_SANDBOX);
  }
  if ((tag === 'img' || tag === 'video') && !node.getAttribute('src')) {
    node.remove();
    return;
  }
  if (tag === 'button') {
    node.setAttribute('type', 'button');
  }
});

/** Returns `html` reduced to the markup the editor produces. */
export function sanitizeRichText(html: string | null | undefined): string {
  if (!html) {
    return '';
  }
  return purifier.sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    ALLOW_UNKNOWN_PROTOCOLS: false,
    RETURN_TRUSTED_TYPE: false,
  });
}

function filterAttribute(
  tag: string,
  name: string,
  value: string,
): string | null {
  switch (name) {
    case 'class':
      return keepClasses(value);
    case 'style':
      return keepStyle(tag, value);
    case 'href':
      return tag === 'a' ? linkHref(value) : null;
    case 'src':
      return mediaSrc(tag, value);
    case 'alt':
      return tag === 'img' ? value : null;
    case 'width':
      return MEDIA_TAGS.has(tag) && /^\d{1,4}$/.test(value.trim())
        ? value.trim()
        : null;
    case 'controls':
    case 'playsinline':
      return tag === 'video' ? '' : null;
    case 'allow':
      return tag === 'iframe' ? 'fullscreen' : null;
    case 'allowfullscreen':
      return tag === 'iframe' ? '' : null;
    case 'sandbox':
      return tag === 'iframe' ? IFRAME_SANDBOX : null;
    case 'type':
      return tag === 'button' ? 'button' : null;
    case 'data-mention-type':
      return tag === 'button' && MENTION_TYPES.has(value.trim().toLowerCase())
        ? value.trim().toLowerCase()
        : null;
    case 'data-mention-id':
      return tag === 'button' && UUID.test(value.trim()) ? value.trim() : null;
    default:
      return null;
  }
}

function keepClasses(value: string): string | null {
  const kept = value.split(/\s+/).filter((token) => ALLOWED_CLASSES.has(token));
  return kept.length ? kept.join(' ') : null;
}

function keepStyle(tag: string, value: string): string | null {
  const lower = value.toLowerCase();
  if (
    ['url(', 'expression', '!', '\\', '/*'].some((token) =>
      lower.includes(token),
    )
  ) {
    return null;
  }
  const kept: string[] = [];
  for (const declaration of value.split(';')) {
    const colon = declaration.indexOf(':');
    if (colon < 0) {
      continue;
    }
    const name = declaration.slice(0, colon).trim().toLowerCase();
    const raw = declaration.slice(colon + 1).trim();
    if (styleAllowed(tag, name, raw)) {
      kept.push(`${name}: ${raw}`);
    }
  }
  return kept.length ? kept.join('; ') : null;
}

function styleAllowed(tag: string, name: string, value: string): boolean {
  const lower = value.toLowerCase();
  switch (name) {
    case 'color':
      return TEXT_TAGS.has(tag) && COLOR.test(value);
    case 'text-align':
      return ['p', 'li', 'blockquote'].includes(tag) && ALIGN.has(lower);
    case 'width':
      return MEDIA_TAGS.has(tag) && WIDTH.test(value);
    case 'font-weight':
      return tag === 'span' && (lower === 'bold' || lower === '700');
    case 'font-style':
      return tag === 'span' && lower === 'italic';
    case 'text-decoration':
      return tag === 'span' && lower === 'underline';
    default:
      return false;
  }
}

function linkHref(value: string): string | null {
  const href = value.trim();
  if (
    href.startsWith('/') &&
    !href.startsWith('//') &&
    !href.includes('\\') &&
    !/\s/.test(href)
  ) {
    return href;
  }
  return httpUrl(href);
}

function mediaSrc(tag: string, value: string): string | null {
  const src = value.trim();
  if (tag === 'iframe') {
    return isAllowedEmbedSrc(src) ? src : null;
  }
  if (tag === 'img') {
    const href = linkHref(src);
    return href && !targetsApi(href) ? href : null;
  }
  if (tag === 'video') {
    const href = httpUrl(src);
    return href && !targetsApi(href) ? href : null;
  }
  return null;
}

/**
 * True when the source path resolves to `/api/...` on any host. Loading it would
 * send the viewer's cookies to the API when the host is this app.
 */
function targetsApi(src: string): boolean {
  const url = parseUrl(src, 'https://base.invalid');
  if (!url) {
    return true;
  }
  let path: string;
  try {
    path = decodeURIComponent(url.pathname);
  } catch {
    return true;
  }
  const segments: string[] = [];
  for (const segment of path.split('/')) {
    if (segment === '' || segment === '.') {
      continue;
    }
    if (segment === '..') {
      segments.pop();
      continue;
    }
    segments.push(segment);
  }
  return segments.length > 0 && segments[0].toLowerCase() === 'api';
}

function httpUrl(value: string): string | null {
  const url = parseUrl(value);
  if (
    !url ||
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    !url.hostname ||
    url.username ||
    url.password
  ) {
    return null;
  }
  return value;
}

function parseUrl(value: string, base?: string): URL | null {
  try {
    return new URL(value, base);
  } catch {
    return null;
  }
}
