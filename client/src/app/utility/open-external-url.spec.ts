import { openExternalUrl, safeExternalUrl } from './open-external-url';

describe('safeExternalUrl', () => {
  it('keeps http and https URLs', () => {
    expect(safeExternalUrl('https://example.org/page')).toBe(
      'https://example.org/page',
    );
    expect(safeExternalUrl(' http://example.org ')).toBe('http://example.org/');
  });

  it('rejects other schemes and invalid input', () => {
    expect(safeExternalUrl('javascript:alert(1)')).toBeNull();
    expect(safeExternalUrl(' JavaScript:alert(1)')).toBeNull();
    expect(
      safeExternalUrl('data:text/html,<script>alert(1)</script>'),
    ).toBeNull();
    expect(safeExternalUrl('/relative/path')).toBeNull();
    expect(safeExternalUrl('')).toBeNull();
    expect(safeExternalUrl(null)).toBeNull();
  });
});

describe('openExternalUrl', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('opens http(s) URLs with noopener', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    openExternalUrl('https://example.org');
    expect(open).toHaveBeenCalledWith(
      'https://example.org/',
      '_blank',
      'noopener,noreferrer',
    );
  });

  it('does not open other schemes', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    openExternalUrl('javascript:alert(1)');
    expect(open).not.toHaveBeenCalled();
  });
});
