import { ApplicationInitStatus } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { $createTextNode, $getRoot, type LexicalEditor } from 'lexical';
import type { Mock } from 'vitest';
import { selectInstanceSettingsState } from '../../../../ngrx/selectors/instance-settings.selectors';
import { ScalesService } from '../../../../services/crud/scales.service';
import { SearchService } from '../../../../services/crud/search.service';
import { UploadService } from '../../../../services/crud/upload.service';
import { WysiwygEditorComponent } from './wysiwyg-editor.component';

describe('WysiwygEditorComponent', () => {
  let fixture: ComponentFixture<WysiwygEditorComponent>;
  let component: WysiwygEditorComponent;
  let onChange: Mock;

  /** Lexical commits a non-discrete update in a microtask. */
  const settle = () => new Promise((resolve) => setTimeout(resolve));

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
    onChange = vi.fn();
    component.registerOnChange(onChange);
    component.writeValue(stored);
    fixture.detectChanges();
    await settle();
  }

  beforeAll(() => {
    // jsdom has no layout. Lexical measures the caret when it moves.
    Range.prototype.getBoundingClientRect ??= () => new DOMRect();
  });

  afterEach(() => fixture?.destroy());

  describe('change detection of the value', () => {
    // What the server stores: no `white-space: pre-wrap`, no editor classes.
    const stored = '<p>Hello <strong>there</strong></p>';

    it('does not report a change when the editor is only focused', async () => {
      await render(stored);

      component.focus();
      await settle();
      lexical().update(() => {
        $getRoot().selectStart();
      });
      await settle();

      expect(onChange).not.toHaveBeenCalled();
    });

    it('does not report a change when the same value is written again', async () => {
      await render(stored);

      component.writeValue(stored);
      component.focus();
      await settle();

      expect(onChange).not.toHaveBeenCalled();
    });

    it('reports an edit', async () => {
      await render(stored);

      lexical().update(() => {
        $getRoot().getLastDescendant()?.insertAfter($createTextNode('!'));
      });
      await settle();

      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange.mock.calls[0][0]).toContain('!');
    });

    it('reports an edit that restores the loaded text only once it differs', async () => {
      await render(stored);

      lexical().update(() => {
        $getRoot().getLastDescendant()?.insertAfter($createTextNode('!'));
      });
      await settle();
      lexical().update(() => {
        $getRoot().getLastDescendant()?.remove();
      });
      await settle();

      expect(onChange).toHaveBeenCalledTimes(2);
      expect(onChange.mock.calls[1][0]).not.toContain('!');
    });
  });
});
