import { Component, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { Subject } from 'rxjs';
import { File as UploadedFile } from '../../../models/file';
import { Video } from '../../../models/video';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { initialInstanceSettingsState } from '../../../ngrx/reducers/instance-settings.reducers';
import {
  FileUploadProgress,
  UploadService,
} from '../../../services/crud/upload.service';
import { LineVideoFormComponent } from './line-video-form.component';

@Component({
  imports: [ReactiveFormsModule, LineVideoFormComponent],
  template: `<lc-line-video-form [formControl]="control" />`,
})
class HostComponent {
  control = new FormControl<Video | null>(null);
  form = viewChild.required(LineVideoFormComponent);
}

describe('LineVideoFormComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let component: LineVideoFormComponent;
  let host: HostComponent;
  let uploads: Subject<FileUploadProgress>[];
  let store: MockStore;

  function uploaded(id: string, name: string): FileUploadProgress {
    const file = Object.assign(new UploadedFile(), {
      id,
      path: `/uploads/${id}.mp4`,
      originalFilename: name,
    });
    return { loaded: 0, total: null, file };
  }

  beforeEach(() => {
    uploads = [];
    TestBed.configureTestingModule({
      imports: [
        HostComponent,
        TranslocoTestingModule.forRoot({
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
          preloadLangs: true,
        }),
      ],
      providers: [
        provideMockStore({
          initialState: {
            instanceSettings: {
              ...initialInstanceSettingsState,
              videoUploadsEnabled: true,
            },
          },
        }),
        {
          provide: UploadService,
          useValue: {
            uploadFileWithProgress: () => {
              const upload = new Subject<FileUploadProgress>();
              uploads.push(upload);
              return upload;
            },
          },
        },
      ],
    });
    // The upload state is under test, not the markup around it.
    TestBed.overrideComponent(LineVideoFormComponent, {
      set: { template: '', imports: [] },
    });
    store = TestBed.inject(MockStore);
    vi.spyOn(store, 'dispatch');
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
    component = host.form();
  });

  it('shows the name of the uploaded file after a successful upload', () => {
    component.uploadVideoFile(new File(['a'], 'first.mp4'));
    expect(component.form.get('fileLabel').value).toBe('first.mp4');

    uploads[0].next(uploaded('file-1', 'first.mp4'));

    expect(component.uploading()).toBe(false);
    expect(host.control.value.fileId).toBe('file-1');
    expect(host.control.value.fileLabel).toBe('first.mp4');
  });

  it('keeps the name of the previous file when a second upload fails', () => {
    component.uploadVideoFile(new File(['a'], 'first.mp4'));
    uploads[0].next(uploaded('file-1', 'first.mp4'));

    component.uploadVideoFile(new File(['b'], 'second.mp4'));
    expect(component.form.get('fileLabel').value).toBe('second.mp4');
    uploads[1].error(new Error('500'));

    expect(component.uploading()).toBe(false);
    expect(store.dispatch).toHaveBeenCalledWith(
      toastNotification('UNKNOWN_ERROR'),
    );
    expect(component.form.get('fileId').value).toBe('file-1');
    expect(component.form.get('fileLabel').value).toBe('first.mp4');
    expect(host.control.value.fileId).toBe('file-1');
    expect(host.control.value.fileLabel).toBe('first.mp4');
  });

  it('shows no file name when the first upload fails', () => {
    component.uploadVideoFile(new File(['a'], 'first.mp4'));
    uploads[0].error(new Error('500'));

    expect(component.form.get('fileId').value).toBeNull();
    expect(component.form.get('fileLabel').value).toBe('');
  });
});
