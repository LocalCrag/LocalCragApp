import { ApplicationInitStatus } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { $getRoot, $isTextNode, type LexicalEditor } from 'lexical';
import { selectInstanceSettingsState } from '../../../../ngrx/selectors/instance-settings.selectors';
import { ScalesService } from '../../../../services/crud/scales.service';
import { SearchService } from '../../../../services/crud/search.service';
import { UploadService } from '../../../../services/crud/upload.service';
import { WysiwygEditorComponent } from './wysiwyg-editor.component';
import { readWysiwygHtml } from './wysiwyg-editor.session';

describe('WysiwygEditorComponent link dialog', () => {
  let fixture: ComponentFixture<WysiwygEditorComponent>;
  let component: WysiwygEditorComponent;

  function lexical(): LexicalEditor {
    return (component as unknown as { editor: LexicalEditor }).editor;
  }

  async function render(stored: string) {
    await TestBed.configureTestingModule({
      imports: [
        WysiwygEditorComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({
          selectors: [{ selector: selectInstanceSettingsState, value: {} }],
        }),
        { provide: UploadService, useValue: {} },
        { provide: SearchService, useValue: {} },
        { provide: ScalesService, useValue: {} },
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(WysiwygEditorComponent);
    component = fixture.componentInstance;
    component.writeValue(stored);
    fixture.detectChanges();
  }

  /** Puts the caret into the first text node, or selects a part of it. */
  function select(anchor: number, focus = anchor) {
    lexical().update(
      () => {
        const text = $getRoot().getFirstDescendant();
        if (!$isTextNode(text)) {
          throw new Error('missing text');
        }
        // Lexical copies the format to the selection when the user moves the caret.
        text.select(anchor, focus).format = text.getFormat();
      },
      { discrete: true },
    );
  }

  function applyLink(url: string): Document {
    component.linkForm.setValue({ url });
    component.applyLink();
    lexical().update(() => {}, { discrete: true });
    return new DOMParser().parseFromString(
      readWysiwygHtml(lexical()),
      'text/html',
    );
  }

  beforeAll(() => {
    // jsdom has no layout. Lexical measures the caret when it moves.
    Range.prototype.getBoundingClientRect ??= () => new DOMRect();
  });

  afterEach(() => fixture?.destroy());

  it('links only the inserted address when the caret is at the end of a text', async () => {
    await render('<p>Hello there</p>');
    select('Hello there'.length);

    const dom = applyLink('example.com');

    const links = dom.querySelectorAll('a');
    expect(links.length).toBe(1);
    expect(links[0].getAttribute('href')).toBe('https://example.com/');
    expect(links[0].textContent).toBe('example.com');
    expect(dom.body.textContent).toBe('Hello thereexample.com');
  });

  it('links only the inserted address when the caret is inside a text', async () => {
    await render('<p>Hello there</p>');
    select('Hello'.length);

    const dom = applyLink('example.com');

    const links = dom.querySelectorAll('a');
    expect(links.length).toBe(1);
    expect(links[0].textContent).toBe('example.com');
    expect(dom.body.textContent).toBe('Helloexample.com there');
  });

  it('keeps the format at the caret for the inserted address', async () => {
    await render('<p><strong>Hello</strong></p>');
    select('Hello'.length);

    const dom = applyLink('example.com');

    const link = dom.querySelector('a');
    expect(link?.textContent).toBe('example.com');
    expect(link?.querySelector('strong')).not.toBeNull();
  });

  it('links the selected text', async () => {
    await render('<p>Hello there</p>');
    select(0, 'Hello'.length);

    const dom = applyLink('example.com');

    const links = dom.querySelectorAll('a');
    expect(links.length).toBe(1);
    expect(links[0].textContent).toBe('Hello');
    expect(dom.body.textContent).toBe('Hello there');
  });

  it('changes the address of a link the caret is in', async () => {
    await render('<p><a href="https://old.example.com/">Hello</a> there</p>');
    select(2);

    const dom = applyLink('example.com');

    const links = dom.querySelectorAll('a');
    expect(links.length).toBe(1);
    expect(links[0].getAttribute('href')).toBe('https://example.com/');
    expect(dom.body.textContent).toContain(' there');
  });
});
