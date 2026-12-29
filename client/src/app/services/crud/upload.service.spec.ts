import { TestBed } from '@angular/core/testing';
import { HttpEventType, provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { File } from '../../models/file';
import { ApiService } from '../core/api.service';
import { FileUploadProgress, UploadService } from './upload.service';

const fileJson = {
  id: 'f1',
  filename: 'abc.jpg',
  originalFilename: 'IMG_1.jpg',
  width: 100,
  height: 50,
  focusY: 0.3,
};

describe('UploadService', () => {
  let service: UploadService;
  let httpMock: HttpTestingController;
  let api: ApiService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(UploadService);
    httpMock = TestBed.inject(HttpTestingController);
    api = TestBed.inject(ApiService);
  });

  afterEach(() => httpMock.verify());

  it('posts the file as multipart "upload" and returns the first file', () => {
    const blob = new Blob(['x'], { type: 'image/jpeg' });
    let result: File | undefined;
    service.uploadFile(blob).subscribe((f) => (result = f));
    const req = httpMock.expectOne(api.uploader.uploadFile());
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toBeInstanceOf(FormData);
    expect((req.request.body as FormData).has('upload')).toBe(true);
    req.flush([fileJson]);
    expect(result).toBeInstanceOf(File);
    expect(result!.id).toBe('f1');
    expect(result!.originalFilename).toBe('IMG_1.jpg');
  });

  it('reports progress and finishes with the stored file', () => {
    const events: FileUploadProgress[] = [];
    service
      .uploadFileWithProgress(new Blob(['x']))
      .subscribe((e) => events.push(e));
    const req = httpMock.expectOne(api.uploader.uploadFile());
    expect(req.request.reportProgress).toBe(true);
    req.event({ type: HttpEventType.Sent });
    req.event({ type: HttpEventType.UploadProgress, loaded: 5, total: 10 });
    req.event({ type: HttpEventType.UploadProgress, loaded: 7 });
    req.flush([fileJson]);
    expect(events.slice(0, 2)).toEqual([
      { loaded: 5, total: 10 },
      { loaded: 7, total: null },
    ]);
    expect(events.length).toBe(3);
    expect(events[2].file).toBeInstanceOf(File);
    expect(events[2].file!.id).toBe('f1');
  });

  it('posts rotation and crop to the transform endpoint', () => {
    const crop = { x: 1, y: 2, width: 3, height: 4 };
    service.transformFile('f1', 90, crop).subscribe();
    const req = httpMock.expectOne(api.files.transform('f1'));
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ rotation: 90, crop });
    req.flush(fileJson);
  });

  it('patches the focus', () => {
    let result: File | undefined;
    service.updateFileFocus('f1', 0.3).subscribe((f) => (result = f));
    const req = httpMock.expectOne(api.files.update('f1'));
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ focusY: 0.3 });
    req.flush(fileJson);
    expect(result).toBeInstanceOf(File);
  });

  describe('saveFileFocusIfChanged', () => {
    function file(focusY: number | null, focusYAtLoad: number | null): File {
      const f = new File();
      f.id = 'f1';
      f.focusY = focusY;
      f.focusYAtLoad = focusYAtLoad;
      return f;
    }

    it('skips files without an id', () => {
      let result: File | null | undefined;
      service.saveFileFocusIfChanged(null).subscribe((r) => (result = r));
      expect(result).toBeNull();
      service.saveFileFocusIfChanged(new File()).subscribe();
      httpMock.expectNone(() => true);
    });

    it('skips an unchanged focus, treating the default as none', () => {
      service.saveFileFocusIfChanged(file(0.5, null)).subscribe();
      service.saveFileFocusIfChanged(file(0.2, 0.2)).subscribe();
      httpMock.expectNone(() => true);
    });

    it('saves a changed focus and sends null for the default', () => {
      service.saveFileFocusIfChanged(file(0.2, null)).subscribe();
      httpMock.expectOne(api.files.update('f1')).flush(fileJson);
      service.saveFileFocusIfChanged(file(0.5, 0.2)).subscribe();
      const req = httpMock.expectOne(api.files.update('f1'));
      expect(req.request.body).toEqual({ focusY: null });
      req.flush(fileJson);
    });
  });
});
