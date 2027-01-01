import { $createTextNode, $getRoot, $createParagraphNode } from 'lexical';
import {
  createWysiwygEditor,
  readWysiwygHtml,
  registerWysiwygEditor,
  writeWysiwygHtml,
} from './wysiwyg-editor.session';
import { sanitizePastedHtml, stripFontSizeAndHeadings } from './wysiwyg-paste';
import { videoNodeForUrl } from './wysiwyg-video-url';
import { IFRAME_SANDBOX } from '../../../../utility/rich-text-sanitizer';

describe('wysiwyg html', () => {
  it('round-trips stored HTML through Lexical', () => {
    const editor = createWysiwygEditor();
    const root = document.createElement('div');
    document.body.appendChild(root);
    registerWysiwygEditor(editor);
    editor.setRootElement(root);

    writeWysiwygHtml(
      editor,
      [
        '<p style="text-align: center"><strong>Hello</strong></p>',
        '<ul><li>One</li></ul>',
        '<p><img src="https://cdn.example.com/a.jpg" width="240" alt="topo"></p>',
        '<p><iframe src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"></iframe></p>',
        '<p><span style="color: #e60000">Red</span></p>',
      ].join(''),
    );

    const html = readWysiwygHtml(editor);
    expect(html).toContain('text-align: center');
    expect(html).toContain('Hello');
    expect(html).toContain('<li');
    expect(html).toContain('One');
    expect(html).toContain('https://cdn.example.com/a.jpg');
    expect(html).toContain('240');
    expect(html).toContain(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    );
    expect(html).toContain('Hello');
    expect(html).toMatch(/color:\s*(#e60000|rgb\(230,\s*0,\s*0\))/i);

    editor.update(
      () => {
        const paragraph = $createParagraphNode();
        const text = $createTextNode('Direct');
        text.toggleFormat('bold');
        paragraph.append(text);
        $getRoot().clear();
        $getRoot().append(paragraph);
      },
      { discrete: true },
    );
    const formatted = readWysiwygHtml(editor);
    expect(formatted).toContain('Direct');
    expect(formatted).toContain('lc-wysiwyg-bold');

    root.remove();
  });

  it('loads headings as paragraphs and drops font size', () => {
    const editor = createWysiwygEditor();
    const root = document.createElement('div');
    document.body.appendChild(root);
    registerWysiwygEditor(editor);
    editor.setRootElement(root);

    writeWysiwygHtml(
      editor,
      '<h1 style="font-size: 40px; text-align: center">Title</h1><p style="font-size: 12px; color: #e60000">Red</p>',
    );

    const html = readWysiwygHtml(editor);
    expect(html).toContain('Title');
    expect(html).toContain('lc-wysiwyg-bold');
    expect(html).toContain('text-align: center');
    expect(html).not.toMatch(/<h[1-6]/i);
    expect(html).not.toMatch(/font-size/i);
    expect(html).toMatch(/color:\s*(#e60000|rgb\(230,\s*0,\s*0\))/i);

    root.remove();
  });

  it('keeps the color of bold, italic and underlined text', () => {
    const editor = createWysiwygEditor();
    const root = document.createElement('div');
    document.body.appendChild(root);
    registerWysiwygEditor(editor);
    editor.setRootElement(root);
    const red = /color:\s*(#e60000|rgb\(230,\s*0,\s*0\))/i;
    // The first three are what the editor itself writes for colored text.
    const cases: [string, string][] = [
      [
        '<b><strong class="lc-wysiwyg-bold" style="color: rgb(230, 0, 0)">x</strong></b>',
        'lc-wysiwyg-bold',
      ],
      [
        '<i><em class="lc-wysiwyg-italic" style="color: rgb(230, 0, 0)">x</em></i>',
        'lc-wysiwyg-italic',
      ],
      [
        '<i><b><strong class="lc-wysiwyg-bold lc-wysiwyg-italic" style="color: rgb(230, 0, 0)">x</strong></b></i>',
        'lc-wysiwyg-bold lc-wysiwyg-italic',
      ],
      ['<b style="color: #e60000">x</b>', 'lc-wysiwyg-bold'],
      ['<i style="color: #e60000">x</i>', 'lc-wysiwyg-italic'],
      ['<u style="color: #e60000">x</u>', 'lc-wysiwyg-underline'],
    ];

    for (const [stored, classes] of cases) {
      writeWysiwygHtml(editor, `<p>${stored}</p>`);
      const html = readWysiwygHtml(editor);
      expect(html).toMatch(red);
      expect(html).toContain(`class="${classes}"`);
    }

    writeWysiwygHtml(editor, '<p><strong>plain</strong></p>');
    const plain = readWysiwygHtml(editor);
    expect(plain).toContain('lc-wysiwyg-bold');
    expect(plain).not.toMatch(/color/i);

    root.remove();
  });
});

describe('wysiwyg stored html', () => {
  function mountEditor() {
    const editor = createWysiwygEditor();
    const root = document.createElement('div');
    document.body.appendChild(root);
    registerWysiwygEditor(editor);
    editor.setRootElement(root);
    return { editor, root };
  }

  it('drops iframes from hosts the server does not allow', () => {
    const { editor, root } = mountEditor();

    writeWysiwygHtml(
      editor,
      '<p>Before<iframe src="https://example.com/embed"></iframe>After</p>',
    );

    expect(root.querySelector('iframe')).toBeNull();
    const html = readWysiwygHtml(editor);
    expect(html).not.toContain('example.com');
    expect(html).not.toContain('<iframe');
    expect(html).toContain('Before');
    expect(html).toContain('After');

    root.remove();
  });

  it('sandboxes allowed embeds in the editor and in the output', () => {
    const { editor, root } = mountEditor();

    writeWysiwygHtml(
      editor,
      '<p><iframe src="https://player.vimeo.com/video/123456789"></iframe></p>',
    );

    const frame = root.querySelector('iframe');
    expect(frame?.getAttribute('src')).toBe(
      'https://player.vimeo.com/video/123456789',
    );
    expect(frame?.getAttribute('sandbox')).toBe(IFRAME_SANDBOX);
    const html = readWysiwygHtml(editor);
    expect(html).toContain('https://player.vimeo.com/video/123456789');
    expect(html).toContain(`sandbox="${IFRAME_SANDBOX}"`);

    root.remove();
  });

  it('applies the allowlist before Lexical parses stored html', () => {
    const { editor, root } = mountEditor();

    writeWysiwygHtml(
      editor,
      [
        '<p><a href="javascript:alert(1)">bad</a> <img src="x" onerror="alert(1)"></p>',
        '<p><span style="color: #e60000; position: fixed">Red</span></p>',
      ].join(''),
    );

    expect(root.querySelector('[onerror]')).toBeNull();
    const html = readWysiwygHtml(editor);
    expect(html).not.toMatch(/javascript:|onerror|position/i);
    expect(html).toContain('bad');
    expect(html).toMatch(/color:\s*(#e60000|rgb\(230,\s*0,\s*0\))/i);

    root.remove();
  });

  it('keeps the spaces around mentions and inline media', () => {
    const mention =
      '<button type="button" class="lc-wysiwyg-link lc-mention" data-mention-type="line" data-mention-id="11111111-1111-4111-8111-111111111111">Vessel</button>';
    const cases = [
      [`<p>See ${mention} ok</p>`, 'See Vessel ok'],
      [`<p><strong>See </strong>${mention}<em> ok</em></p>`, 'See Vessel ok'],
      [`<p>${mention} ${mention}</p>`, 'Vessel Vessel'],
      ['<p>See <img src="https://cdn.example.com/a.jpg"> ok</p>', 'See  ok'],
      ['<p><img src="https://cdn.example.com/a.jpg"> ok</p>', ' ok'],
      ['<p>See <img src="https://cdn.example.com/a.jpg"></p>', 'See '],
      // The editor cannot show this image and drops it.
      ['<p>See <img src="/relative.jpg"> ok</p>', 'See  ok'],
      ['<p>See <br> ok</p>', 'See\nok'],
      [
        '<p>See <iframe src="https://player.vimeo.com/video/123456789"></iframe> ok</p>',
        'See  ok',
      ],
      [
        '<p>See <video src="https://cdn.example.com/a.mp4" controls></video> ok</p>',
        'See  ok',
      ],
    ];

    for (const [stored, text] of cases) {
      const { editor, root } = mountEditor();
      writeWysiwygHtml(editor, stored);
      expect(editor.read(() => $getRoot().getTextContent())).toBe(text);
      const html = readWysiwygHtml(editor);
      expect(html).not.toContain('display');
      expect(html).not.toContain('\uFFFC');
      root.remove();
    }
  });
});

describe('wysiwyg video url', () => {
  it('builds a node only for provider embeds and video files', () => {
    const editor = createWysiwygEditor();
    const built: Record<string, boolean> = {};
    // Lexical reports errors thrown inside update() to onError, so assert outside it.
    editor.update(
      () => {
        for (const url of [
          'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
          'https://cdn.example.com/clip.mp4',
          'https://example.com/embed',
        ]) {
          built[url] = videoNodeForUrl(url) !== null;
        }
      },
      { discrete: true },
    );
    expect(built).toEqual({
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ': true,
      'https://cdn.example.com/clip.mp4': true,
      'https://example.com/embed': false,
    });
  });
});

describe('wysiwyg paste', () => {
  const rich = { lists: true, images: true, videos: true };

  it('keeps only markup the editor can produce', () => {
    const html = sanitizePastedHtml(
      [
        '<h1 style="font-size: 40px; text-align: center">Title</h1>',
        '<p><span style="font-size: 12px; color: #ff0000; font-family: Arial; font-weight: bold">Red</span></p>',
        '<table><tr><td>Cell</td></tr></table>',
        '<script>alert(1)</script>',
        '<a href="javascript:alert(1)">bad</a>',
        '<a href="https://example.com/docs">ok</a>',
        '<iframe src="https://example.com/embed"></iframe>',
        '<iframe src="https://www.youtube.com/watch?v=dQw4w9WgXcQ"></iframe>',
        '<ul><li>One</li></ul>',
      ].join(''),
      rich,
    );

    expect(html).not.toMatch(/<h[1-6]/i);
    expect(html).not.toMatch(/font-size|font-family|javascript:|<script/i);
    expect(html).toContain('text-align: center');
    expect(html).toContain('<strong>Title</strong>');
    expect(html).toContain('Red');
    expect(html).toContain('<strong>');
    expect(html).toContain('Cell');
    expect(html).toContain('https://example.com/docs');
    expect(html).not.toContain('https://example.com/embed');
    expect(html).toContain(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    );
    expect(html).toContain('<ul>');
    expect(html).toContain('One');
  });

  it('drops formatting and keeps a mention when formatting is off', () => {
    const html = sanitizePastedHtml(
      '<p><strong>Hello</strong> <button type="button" data-mention-type="line" data-mention-id="11111111-1111-4111-8111-111111111111">Vessel</button> <a href="https://example.com">link</a></p>',
      { lists: false, images: false, videos: false, formatting: false },
    );
    expect(html).toContain('Hello');
    expect(html).toContain('Vessel');
    expect(html).toContain(
      'data-mention-id="11111111-1111-4111-8111-111111111111"',
    );
    expect(html).toContain('link');
    expect(html).not.toMatch(/<strong|<a /i);
  });

  it('drops lists and images when the toolbar cannot create them', () => {
    const html = sanitizePastedHtml(
      '<ul><li>One</li></ul><img alt="Topo" src="https://cdn.example.com/a.jpg">',
      { lists: false, images: false, videos: false },
    );
    expect(html).toContain('One');
    expect(html).toContain('Topo');
    expect(html).not.toMatch(/<ul|<img/i);
  });

  it('leaves stored html unchanged when it has no heading or font size', () => {
    const html = '<p style="text-align: left"><strong>Hello</strong></p>';
    expect(stripFontSizeAndHeadings(html)).toBe(html);
  });

  it('keeps the text of a pasted mail link and drops the link', () => {
    const html = sanitizePastedHtml(
      '<p>Write to <a href="mailto:jane@example.com">Jane</a> or <a href="https://example.com/">us</a></p>',
      rich,
    );
    expect(html).toContain('Jane');
    expect(html).not.toMatch(/mailto/i);
    expect(html).toContain('<a href="https://example.com/">us</a>');
  });
});
