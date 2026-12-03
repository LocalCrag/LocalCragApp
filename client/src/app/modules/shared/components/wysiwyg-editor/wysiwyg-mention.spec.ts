import { sanitizePastedHtml } from './wysiwyg-paste';
import {
  createWysiwygEditor,
  readWysiwygHtml,
  registerWysiwygEditor,
  writeWysiwygHtml,
} from './wysiwyg-editor.session';
import { Searchable } from '../../../../models/searchable';
import {
  lineMentionLabel,
  mentionDestination,
  mentionPathFromSearchable,
  mentionQueryAt,
  safeMentionHref,
} from './wysiwyg-mention';

describe('mention html', () => {
  const mention =
    '<button type="button" class="lc-mention" data-mention-type="line" data-mention-id="11111111-1111-4111-8111-111111111111">Vessel</button>';

  it('stores a mention as a button without an address', () => {
    const editor = createWysiwygEditor();
    const root = document.createElement('div');
    document.body.appendChild(root);
    registerWysiwygEditor(editor);
    editor.setRootElement(root);

    writeWysiwygHtml(editor, `<p>See ${mention} now</p>`);
    const html = readWysiwygHtml(editor);

    expect(html).toContain('<button');
    expect(html).toContain('type="button"');
    expect(html).toContain('data-mention-type="line"');
    expect(html).toContain(
      'data-mention-id="11111111-1111-4111-8111-111111111111"',
    );
    expect(html).not.toContain('href=');
    expect(html.match(/Vessel/g)?.length).toBe(1);
    root.remove();
  });

  it('keeps a pasted mention and drops a script link', () => {
    const html = sanitizePastedHtml(
      `${mention}<a href="javascript:alert(1)">bad</a>`,
      { lists: true, images: true, videos: true },
    );
    expect(html).toContain('<button');
    expect(html).toContain(
      'data-mention-id="11111111-1111-4111-8111-111111111111"',
    );
    expect(html).toContain('Vessel');
    expect(html).not.toContain('href=');
    expect(html).not.toContain('javascript:');
  });

  it('does not keep a mention that was stored as a link', () => {
    const editor = createWysiwygEditor();
    const root = document.createElement('div');
    document.body.appendChild(root);
    registerWysiwygEditor(editor);
    editor.setRootElement(root);

    writeWysiwygHtml(
      editor,
      '<p>See <a class="lc-mention" data-mention-type="line" data-mention-id="11111111-1111-4111-8111-111111111111" href="/topo/brione/s/a/the-line">Vessel</a> now</p>',
    );

    const html = readWysiwygHtml(editor);
    expect(html).not.toContain('data-mention-id');
    expect(html).toContain('Vessel');
    root.remove();
  });
});

describe('line mention label', () => {
  it('appends the grade the way line titles do', () => {
    expect(lineMentionLabel('Vessel', '7A')).toBe('Vessel 7A');
    expect(lineMentionLabel('Vessel', 'Project [6B / 7A]')).toBe(
      'Vessel Project [6B / 7A]',
    );
    expect(lineMentionLabel('Vessel', '  ')).toBe('Vessel');
  });
});

describe('mention query', () => {
  it('reads the token after @ at the caret', () => {
    expect(mentionQueryAt('See @ves', 8)).toEqual({ start: 4, query: 'ves' });
    expect(mentionQueryAt('@', 1)).toEqual({ start: 0, query: '' });
    expect(mentionQueryAt('See @the vessel', 15)).toEqual({
      start: 4,
      query: 'the vessel',
    });
    expect(mentionQueryAt("See @l'étoile", 13)).toEqual({
      start: 4,
      query: "l'étoile",
    });
    expect(mentionQueryAt('mail a@b.com', 10)).toBeNull();
    expect(mentionQueryAt('(@crag', 6)).toEqual({ start: 1, query: 'crag' });
    expect(mentionQueryAt('See @the vessel,', 16)).toBeNull();
  });
});

describe('mention href', () => {
  it('allows only in-app paths', () => {
    expect(safeMentionHref('/topo/brione')).toBe('/topo/brione');
    expect(safeMentionHref('https://example.com')).toBeNull();
    expect(safeMentionHref('//example.com')).toBeNull();
    expect(safeMentionHref('/topo/a b')).toBeNull();
  });

  it('sends a failed lookup to the not-found page', () => {
    expect(mentionDestination('/topo/brione')).toBe('/topo/brione');
    expect(mentionDestination(null)).toBe('/not-found');
    expect(mentionDestination('https://example.com')).toBe('/not-found');
  });
});

describe('mention path', () => {
  it('builds the address from a search hit', () => {
    const line = Searchable.deserialize({
      type: 'LINE',
      item: {
        id: '11111111-1111-4111-8111-111111111111',
        name: 'Vessel',
        slug: 'the-vessel',
        area: {
          id: '22222222-2222-4222-8222-222222222222',
          name: 'Area',
          slug: 'area',
          sector: {
            id: '33333333-3333-4333-8333-333333333333',
            name: 'Sector',
            slug: 'sector',
            crag: {
              id: '44444444-4444-4444-8444-444444444444',
              name: 'Brione',
              slug: 'brione',
            },
          },
        },
      },
    });
    const hiddenCrag = Searchable.deserialize({
      type: 'CRAG',
      item: {
        id: '55555555-5555-4555-8555-555555555555',
        name: 'Default',
        slug: '_default',
      },
    });

    expect(mentionPathFromSearchable(line)).toBe(
      '/topo/brione/sector/area/the-vessel',
    );
    expect(mentionPathFromSearchable(hiddenCrag)).toBeNull();
  });
});
