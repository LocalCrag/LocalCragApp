import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Component, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { initialDeviceState } from '../../../../../ngrx/reducers/device.reducers';
import { initialInstanceSettingsState } from '../../../../../ngrx/reducers/instance-settings.reducers';
import { ApiService } from '../../../../../services/core/api.service';
import { UploadService } from '../../../../../services/crud/upload.service';
import { SingleImageUploadComponent } from './single-image-upload.component';

const UPLOAD_URL = '/api/upload';

@Component({
  imports: [ReactiveFormsModule, SingleImageUploadComponent],
  template: `<form [formGroup]="form">
    <lc-single-image-upload formControlName="image" />
  </form>`,
})
class HostComponent {
  form = new FormGroup({ image: new FormControl<unknown>(null) });
  upload = viewChild.required(SingleImageUploadComponent);
}

const testProviders = () => [
  provideHttpClient(),
  provideHttpClientTesting(),
  provideMockStore({
    initialState: {
      auth: { user: null },
      device: initialDeviceState,
      instanceSettings: initialInstanceSettingsState,
    },
  }),
  {
    provide: ApiService,
    useValue: { uploader: { uploadFile: () => UPLOAD_URL } },
  },
  { provide: UploadService, useValue: {} },
];

describe('SingleImageUploadComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let http: HttpTestingController;
  const photo = () => new File(['x'], 'photo.jpg', { type: 'image/jpeg' });

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: testProviders(),
    });
    // The pending state is under test, not the markup of the control.
    TestBed.overrideComponent(SingleImageUploadComponent, {
      set: { template: '', imports: [] },
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('is valid without an upload', () => {
    expect(host.form.valid).toBe(true);
  });

  it('keeps the form invalid until the upload has ended', () => {
    const events: unknown[] = [];
    host.form.valueChanges.subscribe((value) => events.push(value));

    host.upload().uploadFiles([photo()]);

    expect(host.form.valid).toBe(false);
    expect(host.form.controls.image.errors).toEqual({ uploading: true });
    // The value is unchanged so far; listeners must not see a change.
    expect(events).toEqual([]);

    http.expectOne(UPLOAD_URL).flush([{ id: 'file-1', filename: 'a.jpg' }]);

    expect(host.form.valid).toBe(true);
    expect(events.length).toBe(1);
    expect((host.form.controls.image.value as { id: string }).id).toBe(
      'file-1',
    );
  });

  it('is valid again after a failed upload', () => {
    host.upload().uploadFiles([photo()]);
    expect(host.form.valid).toBe(false);

    http
      .expectOne(UPLOAD_URL)
      .flush(null, { status: 500, statusText: 'Server Error' });

    expect(host.form.valid).toBe(true);
    expect(host.form.controls.image.value).toEqual(null);
  });

  it('stays invalid while a second upload is still running', () => {
    host.upload().uploadFiles([photo()]);
    host.upload().uploadFiles([photo()]);
    const [first, second] = http.match(UPLOAD_URL);

    first.flush([{ id: 'file-1', filename: 'a.jpg' }]);
    expect(host.form.valid).toBe(false);

    second.flush([{ id: 'file-2', filename: 'b.jpg' }]);
    expect(host.form.valid).toBe(true);
  });
});

describe('SingleImageUploadComponent uploading hint', () => {
  const HINT = 'Please wait until the upload has finished.';
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let http: HttpTestingController;
  const photo = () => new File(['x'], 'photo.jpg', { type: 'image/jpeg' });
  const hint = (): HTMLElement | null => {
    fixture.detectChanges();
    return fixture.nativeElement.querySelector(
      '[data-cy="image-upload-uploading-hint"]',
    );
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        HostComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: { 'singleImageUploader.uploadInProgressHint': HINT } },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: testProviders(),
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('shows no hint without an upload, even after a rejected save', () => {
    expect(hint()).toBeNull();

    host.form.markAllAsTouched();

    expect(hint()).toBeNull();
  });

  it('shows no hint during an upload before a save was tried', () => {
    host.upload().uploadFiles([photo()]);

    expect(hint()).toBeNull();

    http.expectOne(UPLOAD_URL).flush([{ id: 'file-1', filename: 'a.jpg' }]);
  });

  it('shows the hint when a save is tried during an upload, until the upload has finished', () => {
    host.upload().uploadFiles([photo()]);
    // What the forms do when a save is rejected because the form is invalid.
    host.form.markAllAsTouched();

    expect(hint()?.textContent?.trim()).toBe(HINT);

    http.expectOne(UPLOAD_URL).flush([{ id: 'file-1', filename: 'a.jpg' }]);

    expect(hint()).toBeNull();
  });

  it('removes the hint when the upload fails', () => {
    host.upload().uploadFiles([photo()]);
    host.form.markAllAsTouched();
    expect(hint()).not.toBeNull();

    http
      .expectOne(UPLOAD_URL)
      .flush(null, { status: 500, statusText: 'Server Error' });

    expect(hint()).toBeNull();
  });

  it('stops following the store once it is destroyed', () => {
    const upload = host.upload();
    const store = TestBed.inject(MockStore);
    const state = (maxImageSize: number, user: unknown) => ({
      auth: { user },
      device: initialDeviceState,
      instanceSettings: { ...initialInstanceSettingsState, maxImageSize },
    });
    store.setState(state(5, { id: 'user-1' }));
    expect(upload.maxImageSize).toBe(5 * 1048576);
    expect(upload.currentUser()).toEqual({ id: 'user-1' });

    fixture.destroy();
    store.setState(state(9, { id: 'user-2' }));

    expect(upload.maxImageSize).toBe(5 * 1048576);
    expect(upload.currentUser()).toEqual({ id: 'user-1' });
  });
});
