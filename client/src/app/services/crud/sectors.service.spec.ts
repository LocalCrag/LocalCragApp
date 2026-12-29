import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { ApiService } from '../core/api.service';
import { Crag } from '../../models/crag';
import { Sector } from '../../models/sector';
import { reloadMenus } from '../../ngrx/actions/core.actions';
import { SectorsService } from './sectors.service';

const sectorPayload = {
  id: 's1',
  slug: 'north',
  name: 'North',
  description: null,
  rules: null,
  secret: false,
  crag: { id: 'c1', slug: 'my-crag', name: 'My Crag' },
};

describe('SectorsService', () => {
  let service: SectorsService;
  let httpMock: HttpTestingController;
  let api: ApiService;
  let store: MockStore;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideMockStore(),
      ],
    });
    service = TestBed.inject(SectorsService);
    httpMock = TestBed.inject(HttpTestingController);
    api = TestBed.inject(ApiService);
    store = TestBed.inject(MockStore);
    vi.spyOn(store, 'dispatch');
  });

  afterEach(() => httpMock.verify());

  it('uses the server sector routes', () => {
    expect(api.sectors.create('c')).toMatch(/\/api\/crags\/c\/sectors$/);
    expect(api.sectors.getDetail('s')).toMatch(/\/api\/sectors\/s$/);
    expect(api.sectors.move('s')).toMatch(/\/api\/sectors\/s\/move$/);
    expect(api.sectors.updateOrder('c')).toMatch(
      /\/api\/crags\/c\/sectors\/update-order$/,
    );
    expect(api.sectors.findByName()).toMatch(/\/api\/sectors\/find-by-name$/);
  });

  it('creates a sector in a crag', () => {
    const sector = Sector.deserialize(sectorPayload);
    let result: Sector | undefined;
    service.createSector(sector, 'my-crag').subscribe((s) => (result = s));
    const req = httpMock.expectOne(api.sectors.create('my-crag'));
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(Sector.serialize(sector));
    req.flush(sectorPayload);
    expect(result).toBeInstanceOf(Sector);
    expect(result!.crag).toBeInstanceOf(Crag);
    expect(result!.routerLink).toBe('/topo/my-crag/north');
    expect(store.dispatch).toHaveBeenCalledWith(reloadMenus());
  });

  it('lists the sectors of a crag', () => {
    let result: Sector[] = [];
    service.getSectors('my-crag').subscribe((s) => (result = s));
    const req = httpMock.expectOne(api.sectors.getList('my-crag'));
    expect(req.request.method).toBe('GET');
    req.flush([sectorPayload]);
    expect(result[0]).toBeInstanceOf(Sector);
  });

  it('finds by name with an optional excludeId', () => {
    service.findByName('North', 's1').subscribe();
    const req = httpMock.expectOne((r) => r.url === api.sectors.findByName());
    expect(req.request.params.get('name')).toBe('North');
    expect(req.request.params.get('excludeId')).toBe('s1');
    req.flush([sectorPayload]);
  });

  it('loads, updates and deletes a sector by slug', () => {
    service.getSector('north').subscribe();
    httpMock.expectOne(api.sectors.getDetail('north')).flush(sectorPayload);

    const sector = Sector.deserialize(sectorPayload);
    service.updateSector(sector).subscribe();
    const put = httpMock.expectOne(api.sectors.update('north'));
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual(Sector.serialize(sector));
    put.flush(sectorPayload);

    service.deleteSector(sector).subscribe();
    const del = httpMock.expectOne(api.sectors.delete('north'));
    expect(del.request.method).toBe('DELETE');
    del.flush(null);

    expect(store.dispatch).toHaveBeenCalledTimes(2);
  });

  it('updates the sector order of a crag', () => {
    service.updateSectorOrder({ s1: 1 }, 'my-crag').subscribe();
    const req = httpMock.expectOne(api.sectors.updateOrder('my-crag'));
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ s1: 1 });
    req.flush(null);
    expect(store.dispatch).toHaveBeenCalledWith(reloadMenus());
  });

  it('loads grades', () => {
    service.getSectorGrades('north').subscribe();
    const req = httpMock.expectOne(api.sectors.getGrades('north'));
    expect(req.request.method).toBe('GET');
    req.flush({});
  });

  it('moves a sector to another crag', () => {
    let result: Sector | undefined;
    service.moveSector('north', 'c2').subscribe((s) => (result = s));
    const req = httpMock.expectOne(api.sectors.move('north'));
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ cragId: 'c2' });
    req.flush(sectorPayload);
    expect(result).toBeInstanceOf(Sector);
    expect(store.dispatch).toHaveBeenCalledWith(reloadMenus());
  });
});
