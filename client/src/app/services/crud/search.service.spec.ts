import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { MAX_SEARCH_QUERY_LENGTH, SearchService } from './search.service';
import { ApiService } from '../core/api.service';

describe('SearchService', () => {
  let service: SearchService;
  let httpMock: HttpTestingController;
  let api: ApiService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(SearchService);
    httpMock = TestBed.inject(HttpTestingController);
    api = TestBed.inject(ApiService);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('cuts long queries to the maximum length', () => {
    const query = 'a'.repeat(MAX_SEARCH_QUERY_LENGTH + 20);
    service.search(query).subscribe();
    const request = httpMock.expectOne(() => true);
    expect(request.request.url).toBe(
      api.search.search('a'.repeat(MAX_SEARCH_QUERY_LENGTH)),
    );
    request.flush([]);
  });

  it('encodes the query as one path segment', () => {
    service.search('50/50 #1?').subscribe();
    const request = httpMock.expectOne(() => true);
    expect(request.request.url.endsWith('search/50%2F50%20%231%3F')).toBe(true);
    request.flush([]);
  });
});
