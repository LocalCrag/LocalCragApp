import { shouldCreateSentryRequestSpan } from './sentry-request-span';

describe('shouldCreateSentryRequestSpan', () => {
  const page = 'https://crag.example.org/topo/some-crag';

  it('keeps spans for relative API requests', () => {
    expect(shouldCreateSentryRequestSpan('/api/crags', page, '')).toBe(true);
    expect(shouldCreateSentryRequestSpan('api/crags', page, '')).toBe(true);
  });

  it('keeps spans for absolute requests to the page origin', () => {
    expect(
      shouldCreateSentryRequestSpan(
        'https://crag.example.org/api/lines?page=1',
        page,
        '',
      ),
    ).toBe(true);
    expect(
      shouldCreateSentryRequestSpan(
        'https://crag.example.org/assets/i18n/en.json',
        page,
        '',
      ),
    ).toBe(true);
  });

  it('keeps spans for the configured API host on another origin', () => {
    expect(
      shouldCreateSentryRequestSpan(
        'http://localhost:5000/api/crags',
        'http://localhost:4200/topo',
        'http://localhost:5000',
      ),
    ).toBe(true);
  });

  it.each([
    ['raster tile', 'https://tile.openstreetmap.org/12/2148/1387.png'],
    [
      'terrain (DEM) tile',
      'https://tiles.mapterhorn.com/12/2148/1387.webp?key=abc',
    ],
    [
      'vector tile',
      'https://tiles.openfreemap.org/planet/20250101/14/8593/5550.pbf',
    ],
    [
      'glyph range',
      'https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/0-255.pbf',
    ],
    ['sprite json', 'https://tiles.openfreemap.org/sprites/ofm_f384/ofm.json'],
    [
      'sprite image',
      'https://tiles.openfreemap.org/sprites/ofm_f384/ofm@2x.png',
    ],
    ['style', 'https://tiles.openfreemap.org/styles/liberty'],
    ['TileJSON', 'https://tiles.openfreemap.org/planet'],
    ['protocol-relative URL', '//tiles.example.com/1/2/3.png'],
  ])('drops the span for a %s on another host', (_kind, url) => {
    expect(shouldCreateSentryRequestSpan(url, page, '')).toBe(false);
    expect(
      shouldCreateSentryRequestSpan(url, page, 'https://api.example.org'),
    ).toBe(false);
  });

  it('treats another port or scheme as another origin', () => {
    expect(
      shouldCreateSentryRequestSpan(
        'https://crag.example.org:8443/tiles/1/2/3.png',
        page,
        '',
      ),
    ).toBe(false);
    expect(
      shouldCreateSentryRequestSpan(
        'http://crag.example.org/tiles/1/2/3.png',
        page,
        '',
      ),
    ).toBe(false);
  });

  it('keeps the span when the URL cannot be parsed', () => {
    expect(shouldCreateSentryRequestSpan('http://[', page, '')).toBe(true);
    expect(shouldCreateSentryRequestSpan('/api/crags', '', '')).toBe(true);
  });

  it('ignores an API host that cannot be parsed', () => {
    expect(
      shouldCreateSentryRequestSpan(
        'https://tile.openstreetmap.org/1/2/3.png',
        page,
        'http://[',
      ),
    ).toBe(false);
  });
});
