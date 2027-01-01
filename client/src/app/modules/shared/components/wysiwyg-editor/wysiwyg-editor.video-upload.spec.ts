import { ApplicationInitStatus } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { Subject } from 'rxjs';
import { selectInstanceSettingsState } from '../../../../ngrx/selectors/instance-settings.selectors';
import { ScalesService } from '../../../../services/crud/scales.service';
import { SearchService } from '../../../../services/crud/search.service';
import { UploadService } from '../../../../services/crud/upload.service';
import { WysiwygEditorComponent } from './wysiwyg-editor.component';

describe('WysiwygEditorComponent video upload dialog', () => {
  let fixture: ComponentFixture<WysiwygEditorComponent>;
  let component: WysiwygEditorComponent;
  let upload: Subject<{ path: string }>;

  /** Lexical commits a non-discrete update in a microtask. */
  const settle = () => new Promise((resolve) => setTimeout(resolve));

  function selectVideo() {
    const input = document.createElement('input');
    input.type = 'file';
    Object.defineProperty(input, 'files', {
      value: [new File(['x'], 'clip.mp4', { type: 'video/mp4' })],
    });
    component.onVideoSelected({ target: input } as unknown as Event);
  }

  beforeAll(() => {
    // jsdom has no layout. Lexical measures the caret when it moves.
    Range.prototype.getBoundingClientRect ??= () => new DOMRect();
  });

  beforeEach(async () => {
    upload = new Subject();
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
          selectors: [
            {
              selector: selectInstanceSettingsState,
              value: { videoUploadsEnabled: true },
            },
          ],
        }),
        { provide: UploadService, useValue: { uploadFile: () => upload } },
        { provide: SearchService, useValue: {} },
        { provide: ScalesService, useValue: {} },
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(WysiwygEditorComponent);
    component = fixture.componentInstance;
    component.writeValue('<p>Text</p>');
    fixture.detectChanges();
    await settle();
  });

  afterEach(() => fixture?.destroy());

  it('closes the dialog after the uploaded video was inserted', async () => {
    const onChange = vi.fn();
    component.registerOnChange(onChange);
    component.openVideo('upload');
    selectVideo();
    expect(component.uploading()).toBe(true);
    expect(component.panel).toBe('video');

    upload.next({ path: 'https://files.example.org/clip.mp4' });
    await settle();

    expect(component.uploading()).toBe(false);
    expect(component.panel).toBeNull();
    expect(component.videoSource).toBeNull();
    expect(onChange.mock.lastCall![0]).toContain(
      'https://files.example.org/clip.mp4',
    );
  });

  it('keeps the dialog open after a failed upload', () => {
    component.openVideo('upload');
    selectVideo();

    upload.error(new Error('500'));

    expect(component.uploading()).toBe(false);
    expect(component.panel).toBe('video');
    expect(component.videoSource).toBe('upload');
  });
});
