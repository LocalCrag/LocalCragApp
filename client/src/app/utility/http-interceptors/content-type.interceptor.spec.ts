import {
  HTTP_INTERCEPTORS,
  HttpClient,
  provideHttpClient,
  withInterceptorsFromDi,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApiService } from '../../services/core/api.service';
import { ContentTypeInterceptor } from './content-type.interceptor';

describe('ContentTypeInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let api: ApiService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        {
          provide: HTTP_INTERCEPTORS,
          useClass: ContentTypeInterceptor,
          multi: true,
        },
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    api = TestBed.inject(ApiService);
  });

  afterEach(() => backend.verify());

  it('sends JSON content type to API endpoints', () => {
    const url = api.auth.login();
    http.post(url, { email: 'a@b.c' }).subscribe();

    expect(backend.expectOne(url).request.headers.get('Content-Type')).toBe(
      'application/json',
    );
  });

  it('sets the JSON content type on reads as well', () => {
    const url = api.auth.me();
    http.get(url).subscribe();

    expect(backend.expectOne(url).request.headers.get('Content-Type')).toBe(
      'application/json',
    );
  });

  it('leaves file uploads to the browser so the multipart boundary is kept', () => {
    const url = api.uploader.uploadFile();
    const body = new FormData();
    body.append('upload', new Blob(['x']));
    http.post(url, body).subscribe();

    const request = backend.expectOne(url).request;
    expect(request.headers.has('Content-Type')).toBe(false);
    expect(request.body).toBe(body);
  });
});
