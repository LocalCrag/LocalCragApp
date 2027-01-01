/**
 * Decides which fetch/XHR requests get a span in Sentry tracing.
 *
 * MapLibre loads raster and terrain (DEM) tiles, glyphs, sprites, styles and
 * TileJSON with `fetch` on the main thread. The tile hosts come from the map
 * styles and overlays of the instance settings and from the styles they link
 * to, so they are not known up front. A tiled map sends many parallel
 * requests with large responses by design, and Sentry's "N+1 API Call" and
 * "Large HTTP payload" detectors flag those spans on every map view.
 *
 * Only requests to the app itself are traced: the origin the page was loaded
 * from and the origin of the configured API host.
 */
export function shouldCreateSentryRequestSpan(
  url: string,
  pageUrl: string,
  apiHost: string,
): boolean {
  let requestOrigin: string;
  let pageOrigin: string;
  try {
    requestOrigin = new URL(url, pageUrl).origin;
    pageOrigin = new URL(pageUrl).origin;
  } catch {
    // Keep the span when the URL cannot be judged.
    return true;
  }
  if (requestOrigin === pageOrigin) {
    return true;
  }
  if (!apiHost) {
    return false;
  }
  try {
    return requestOrigin === new URL(apiHost, pageUrl).origin;
  } catch {
    return false;
  }
}
