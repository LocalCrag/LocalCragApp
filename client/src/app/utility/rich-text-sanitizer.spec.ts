import { sanitizeRichText } from './rich-text-sanitizer';

describe('sanitizeRichText', () => {
  it('returns an empty string for empty input', () => {
    expect(sanitizeRichText(null)).toBe('');
    expect(sanitizeRichText(undefined)).toBe('');
    expect(sanitizeRichText('')).toBe('');
  });

  it('removes event handlers', () => {
    const result = sanitizeRichText('<img src=x onerror="alert(1)">');
    expect(result).not.toContain('onerror');
    expect(result).not.toContain('<img');
  });

  it('removes scripts and their content', () => {
    expect(sanitizeRichText('<p>a</p><script>alert(1)</script>')).toBe(
      '<p>a</p>',
    );
  });

  it('removes javascript and data URLs', () => {
    expect(
      sanitizeRichText('<a href="javascript:alert(1)">x</a>'),
    ).not.toContain('javascript');
    expect(
      sanitizeRichText('<a href=" JaVaScRiPt:alert(1)">x</a>'),
    ).not.toContain('alert');
    expect(
      sanitizeRichText('<img src="data:image/svg+xml,<svg onload=alert(1)>">'),
    ).not.toContain('data:');
  });

  it('removes tags the editor does not produce', () => {
    const result = sanitizeRichText(
      '<svg><animate onbegin="alert(1)"></animate></svg><form><input></form><style>*{}</style><p>ok</p>',
    );
    expect(result).toBe('<p>ok</p>');
  });

  it('keeps editor formatting', () => {
    const html =
      '<p style="text-align: center">a <strong>b</strong> <span style="color: #ff0000">c</span></p><ul class="lc-wysiwyg-ul"><li>d</li></ul>';
    expect(sanitizeRichText(html)).toBe(html);
  });

  it('drops styles outside the allowlist', () => {
    expect(
      sanitizeRichText(
        '<p style="position: fixed; inset: 0; color: red">x</p><span style="background: url(https://e.x/a)">y</span>',
      ),
    ).toBe('<p style="color: red">x</p><span>y</span>');
  });

  it('drops classes outside the allowlist', () => {
    expect(
      sanitizeRichText('<p class="fixed inset-0 lc-wysiwyg-bold">x</p>'),
    ).toBe('<p class="lc-wysiwyg-bold">x</p>');
  });

  it('keeps http and relative links', () => {
    expect(sanitizeRichText('<a href="https://example.com/a">x</a>')).toBe(
      '<a href="https://example.com/a">x</a>',
    );
    expect(sanitizeRichText('<a href="/topo/crag">x</a>')).toBe(
      '<a href="/topo/crag">x</a>',
    );
    expect(sanitizeRichText('<a href="//evil.example">x</a>')).toBe('<a>x</a>');
  });

  it('keeps valid mention buttons', () => {
    const html =
      '<button type="button" class="lc-wysiwyg-link lc-mention" data-mention-type="line" data-mention-id="0b7d3f5e-2a4c-4e8b-9f1a-6c5d4e3b2a10">Line</button>';
    expect(sanitizeRichText(html)).toBe(html);
  });

  it('drops invalid mention data and forces button type', () => {
    expect(
      sanitizeRichText(
        '<button type="submit" data-mention-type="evil" data-mention-id="x" onclick="alert(1)">a</button>',
      ),
    ).toBe('<button type="button">a</button>');
  });

  it('keeps provider frames and forces the sandbox', () => {
    const result = sanitizeRichText(
      '<iframe src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ" sandbox="allow-top-navigation allow-scripts" allowfullscreen></iframe>',
    );
    expect(result).toContain(
      'src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"',
    );
    expect(result).toContain(
      'sandbox="allow-scripts allow-same-origin allow-popups allow-presentation"',
    );
    expect(result).not.toContain('allow-top-navigation');
  });

  it('removes frames from other hosts', () => {
    expect(
      sanitizeRichText('<iframe src="https://evil.example/x"></iframe>'),
    ).toBe('');
    expect(
      sanitizeRichText(
        '<iframe srcdoc="<script>alert(1)</script>" src="https://player.vimeo.com/video/1"></iframe>',
      ),
    ).not.toContain('srcdoc');
  });

  it('drops image and video sources under /api/', () => {
    for (const src of [
      '/api/users',
      '/files/../api/users',
      'https://localcrag.example/api/users',
      'https://localcrag.example/API/users',
      'https://localcrag.example/%2e%2e/api/users',
      'https://localcrag.example/%61pi/users',
      'https://localcrag.example//api/users',
    ]) {
      expect(sanitizeRichText(`<p><img src="${src}"></p>`)).toBe('<p></p>');
      expect(
        sanitizeRichText(`<p><video src="${src}" controls></video></p>`),
      ).toBe('<p></p>');
    }
  });

  it('keeps storage and external image and video sources', () => {
    const html =
      '<p><img src="https://bucket.storage.example.com/a_xl.jpg">' +
      '<img src="https://cdn.example.com/apis/a.png">' +
      '<video src="https://bucket.storage.example.com/a.mp4" controls=""></video></p>';
    expect(sanitizeRichText(html)).toBe(html);
  });
});
