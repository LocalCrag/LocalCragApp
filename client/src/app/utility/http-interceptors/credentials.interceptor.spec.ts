import {
  HttpClient,
  provideHttpClient,
  withInterceptorsFromDi,
  HTTP_INTERCEPTORS,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import {
  CredentialsInterceptor,
  isApiRequest,
} from './credentials.interceptor';

describe('CredentialsInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  const api = `${environment.apiHost}/api/`;

  beforeEach(() => {
    document.cookie = 'lc_csrf=csrf-value; path=/';
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        {
          provide: HTTP_INTERCEPTORS,
          useClass: CredentialsInterceptor,
          multi: true,
        },
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    backend.verify();
    document.cookie = 'lc_csrf=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
  });

  it('sends credentials and the CSRF header to the API', () => {
    http.post(`${api}logout`, {}).subscribe();

    const request = backend.expectOne(`${api}logout`).request;
    expect(request.withCredentials).toBe(true);
    expect(request.headers.get('X-CSRF-Token')).toBe('csrf-value');
  });

  it('sends credentials without the CSRF header for reads', () => {
    http.get(`${api}me`).subscribe();

    const request = backend.expectOne(`${api}me`).request;
    expect(request.withCredentials).toBe(true);
    expect(request.headers.has('X-CSRF-Token')).toBe(false);
  });

  it('sends neither to another host', () => {
    const upload = 'https://storage.example.com/bucket/file?signature=x';
    http.put(upload, new Blob()).subscribe();

    const request = backend.expectOne(upload).request;
    expect(request.withCredentials).toBe(false);
    expect(request.headers.has('X-CSRF-Token')).toBe(false);
  });
});

describe('isApiRequest', () => {
  it('matches the configured API origin only', () => {
    expect(
      isApiRequest('https://api.example.com/api/me', 'https://api.example.com'),
    ).toBe(true);
    expect(
      isApiRequest(
        'https://other.example.com/api/me',
        'https://api.example.com',
      ),
    ).toBe(false);
    expect(
      isApiRequest(
        'https://api.example.com.evil.test/api/me',
        'https://api.example.com',
      ),
    ).toBe(false);
  });

  it('treats an empty API host as the page origin', () => {
    expect(isApiRequest('/api/me', '')).toBe(true);
    expect(isApiRequest(`${location.origin}/api/me`, '')).toBe(true);
    expect(isApiRequest('https://storage.example.com/x', '')).toBe(false);
  });
});
