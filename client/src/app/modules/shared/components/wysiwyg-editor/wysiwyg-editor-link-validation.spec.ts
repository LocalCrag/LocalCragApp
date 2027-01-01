import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { selectInstanceSettingsState } from '../../../../ngrx/selectors/instance-settings.selectors';
import { ScalesService } from '../../../../services/crud/scales.service';
import { SearchService } from '../../../../services/crud/search.service';
import { UploadService } from '../../../../services/crud/upload.service';
import { sanitizeRichText } from '../../../../utility/rich-text-sanitizer';
import { WysiwygEditorComponent } from './wysiwyg-editor.component';

describe('WysiwygEditorComponent link address', () => {
  let component: WysiwygEditorComponent;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        WysiwygEditorComponent,
        TranslocoTestingModule.forRoot({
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
    });
    // Not rendered: only the form of the link dialog is used.
    component = TestBed.createComponent(
      WysiwygEditorComponent,
    ).componentInstance;
  });

  function errors(url: string) {
    component.linkForm.setValue({ url });
    return component.linkForm.controls.url.errors;
  }

  it('accepts web addresses', () => {
    expect(errors('example.com')).toBeNull();
    expect(errors('https://example.com/topo?x=1')).toBeNull();
    expect(errors('https://example.com/@jane')).toBeNull();
    expect(errors('https://jane@example.com/')).toEqual({ invalidUrl: true });
  });

  // The server and the client allowlist keep only http(s) links and in-app
  // paths, so a mail link would be stored as plain text.
  it('rejects email addresses and mailto links', () => {
    for (const url of [
      'jane@example.com',
      'mailto:jane@example.com',
      'MAILTO:jane@example.com',
    ]) {
      expect(errors(url)).toEqual({ invalidUrl: true });
    }
    expect(
      sanitizeRichText('<p><a href="mailto:jane@example.com">x</a></p>'),
    ).not.toContain('href');
  });
});
