/**
 * Returns the URL when it uses http or https, otherwise null.
 *
 * `window.open` bypasses the sanitizing Angular applies to `[href]` bindings, so a
 * `javascript:` URL opened from a click handler would run in the app's origin.
 */
export const safeExternalUrl = (
  url: string | null | undefined,
): string | null => {
  if (!url) {
    return null;
  }
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
      ? parsed.href
      : null;
  } catch {
    return null;
  }
};

/**
 * Opens an http(s) URL without giving the new page a handle on this window.
 * Other schemes are ignored.
 */
export const openExternalUrl = (
  url: string | null | undefined,
  target = '_blank',
): void => {
  const safeUrl = safeExternalUrl(url);
  if (safeUrl) {
    window.open(safeUrl, target, 'noopener,noreferrer');
  }
};
