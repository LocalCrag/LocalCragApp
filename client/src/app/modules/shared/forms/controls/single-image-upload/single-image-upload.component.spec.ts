import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Component, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { provideMockStore } from '@ngrx/store/testing';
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

describe('SingleImageUploadComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let http: HttpTestingController;
  const photo = () => new File(['x'], 'photo.jpg', { type: 'image/jpeg' });

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideMockStore({
          initialState: {
            auth: { user: null },
            instanceSettings: initialInstanceSettingsState,
          },
        }),
        {
          provide: ApiService,
          useValue: { uploader: { uploadFile: () => UPLOAD_URL } },
        },
        { provide: UploadService, useValue: {} },
      ],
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
