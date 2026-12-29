import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApiService } from '../core/api.service';
import { CondicasterCragHit, CondicasterService } from './condicaster.service';

describe('CondicasterService', () => {
  let service: CondicasterService;
  let httpMock: HttpTestingController;
  let api: ApiService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(CondicasterService);
    httpMock = TestBed.inject(HttpTestingController);
    api = TestBed.inject(ApiService);
  });

  afterEach(() => httpMock.verify());

  it('loads the quota', () => {
    service.getQuota().subscribe();
    const req = httpMock.expectOne(api.condicaster.getQuota());
    expect(req.request.method).toBe('GET');
    req.flush({});
  });

  it('loads conditions for a level and slug', () => {
    service.getConditions('sector', 'west').subscribe();
    const req = httpMock.expectOne(
      api.condicaster.getConditions('sector', 'west'),
    );
    expect(req.request.url.endsWith('condicaster/conditions/sector/west')).toBe(
      true,
    );
    req.flush({});
  });

  it('searches crags by lat/lon and unwraps the list', () => {
    let hits: CondicasterCragHit[] | undefined;
    service.searchCrags(49.5, 11.25).subscribe((r) => (hits = r));
    const req = httpMock.expectOne(
      (r) => r.url === api.condicaster.searchCrags(),
    );
    expect(req.request.params.get('lat')).toBe('49.5');
    expect(req.request.params.get('lon')).toBe('11.25');
    const crag = {
      cragId: 1,
      name: 'Crag',
      areaName: null,
      countryName: null,
      distanceKm: 2,
    };
    req.flush({ crags: [crag] });
    expect(hits).toEqual([crag]);
  });

  it('returns an empty list when the response has no crags', () => {
    let hits: CondicasterCragHit[] | undefined;
    service.searchCrags(0, 0).subscribe((r) => (hits = r));
    httpMock
      .expectOne((r) => r.url === api.condicaster.searchCrags())
      .flush({});
    expect(hits).toEqual([]);
  });
});
