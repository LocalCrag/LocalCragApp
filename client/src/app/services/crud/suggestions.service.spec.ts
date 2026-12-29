import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApiService } from '../core/api.service';
import { SuggestionsService } from './suggestions.service';

describe('SuggestionsService', () => {
  let service: SuggestionsService;
  let httpMock: HttpTestingController;
  let api: ApiService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(SuggestionsService);
    httpMock = TestBed.inject(HttpTestingController);
    api = TestBed.inject(ApiService);
  });

  afterEach(() => httpMock.verify());

  it('loads the queue as-is', () => {
    const queue = { lines: [], topoImages: [] };
    let result: unknown;
    service.getQueue().subscribe((r) => (result = r));
    const req = httpMock.expectOne(api.suggestions.getList());
    expect(req.request.method).toBe('GET');
    req.flush(queue);
    expect(result).toEqual(queue);
  });

  it.each([
    ['publishLine', (a: ApiService) => a.lines.publish('l-1'), 'l-1'],
    ['rejectLine', (a: ApiService) => a.lines.reject('l-1'), 'l-1'],
    ['publishTopoImage', (a: ApiService) => a.topoImages.publish('t-1'), 't-1'],
    ['rejectTopoImage', (a: ApiService) => a.topoImages.reject('t-1'), 't-1'],
  ] as const)('%s posts the message', (method, url, id) => {
    service[method](id, 'Thanks!').subscribe();
    const req = httpMock.expectOne(url(api));
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ message: 'Thanks!' });
    req.flush(null);

    service[method](id, null).subscribe();
    expect(httpMock.expectOne(url(api)).request.body).toEqual({
      message: null,
    });
  });
});
