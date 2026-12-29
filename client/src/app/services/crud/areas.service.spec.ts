import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { ApiService } from '../core/api.service';
import { Area } from '../../models/area';
import { Sector } from '../../models/sector';
import { reloadMenus } from '../../ngrx/actions/core.actions';
import { AreasService } from './areas.service';

const areaPayload = {
  id: 'a1',
  slug: 'boulder-1',
  name: 'Boulder 1',
  description: null,
  secret: false,
  sector: {
    id: 's1',
    slug: 'north',
    name: 'North',
    crag: { id: 'c1', slug: 'my-crag', name: 'My Crag' },
  },
};

describe('AreasService', () => {
  let service: AreasService;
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
    service = TestBed.inject(AreasService);
    httpMock = TestBed.inject(HttpTestingController);
    api = TestBed.inject(ApiService);
    store = TestBed.inject(MockStore);
    vi.spyOn(store, 'dispatch');
  });

  afterEach(() => httpMock.verify());

  it('uses the server area routes', () => {
    expect(api.areas.create('s')).toMatch(/\/api\/sectors\/s\/areas$/);
    expect(api.areas.getDetail('a')).toMatch(/\/api\/areas\/a$/);
    expect(api.areas.getGrades('a')).toMatch(/\/api\/areas\/a\/grades$/);
    expect(api.areas.move('a')).toMatch(/\/api\/areas\/a\/move$/);
    expect(api.areas.updateOrder('s')).toMatch(
      /\/api\/sectors\/s\/areas\/update-order$/,
    );
  });

  it('creates an area in a sector', () => {
    const area = Area.deserialize(areaPayload);
    let result: Area | undefined;
    service.createArea(area, 'north').subscribe((a) => (result = a));
    const req = httpMock.expectOne(api.areas.create('north'));
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(Area.serialize(area));
    req.flush(areaPayload);
    expect(result).toBeInstanceOf(Area);
    expect(result!.sector).toBeInstanceOf(Sector);
    expect(result!.routerLink).toBe('/topo/my-crag/north/boulder-1');
    expect(store.dispatch).toHaveBeenCalledWith(reloadMenus());
  });

  it('lists the areas of a sector', () => {
    let result: Area[] = [];
    service.getAreas('north').subscribe((a) => (result = a));
    httpMock.expectOne(api.areas.getList('north')).flush([areaPayload]);
    expect(result[0]).toBeInstanceOf(Area);
  });

  it('finds by name', () => {
    service.findByName('Boulder').subscribe();
    const req = httpMock.expectOne((r) => r.url === api.areas.findByName());
    expect(req.request.params.get('name')).toBe('Boulder');
    expect(req.request.params.has('excludeId')).toBe(false);
    req.flush([]);
  });

  it('loads, updates and deletes an area by slug', () => {
    service.getArea('boulder-1').subscribe();
    httpMock.expectOne(api.areas.getDetail('boulder-1')).flush(areaPayload);

    const area = Area.deserialize(areaPayload);
    service.updateArea(area).subscribe();
    const put = httpMock.expectOne(api.areas.update('boulder-1'));
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual(Area.serialize(area));
    put.flush(areaPayload);

    service.deleteArea(area).subscribe();
    const del = httpMock.expectOne(api.areas.delete('boulder-1'));
    expect(del.request.method).toBe('DELETE');
    del.flush(null);
    expect(store.dispatch).toHaveBeenCalledTimes(2);
  });

  it('updates the area order and loads grades', () => {
    service.updateAreaOrder({ a1: 0 }, 'north').subscribe();
    const req = httpMock.expectOne(api.areas.updateOrder('north'));
    expect(req.request.method).toBe('PUT');
    req.flush(null);

    service.getAreaGrades('boulder-1').subscribe();
    httpMock.expectOne(api.areas.getGrades('boulder-1')).flush({});
  });

  it('moves an area to another sector', () => {
    service.moveArea('boulder-1', 's2').subscribe();
    const req = httpMock.expectOne(api.areas.move('boulder-1'));
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ sectorId: 's2' });
    req.flush(areaPayload);
    expect(store.dispatch).toHaveBeenCalledWith(reloadMenus());
  });
});
