import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { ApiService } from '../core/api.service';
import { Crag } from '../../models/crag';
import { reloadMenus } from '../../ngrx/actions/core.actions';
import { CragsService } from './crags.service';

const cragPayload = {
  id: 'c1',
  slug: 'my-crag',
  name: 'My Crag',
  description: '<p>desc</p>',
  shortDescription: 'short',
  rules: '<p>rules</p>',
  rulesTitle: 'Rules',
  rulesUpdatedAt: '2026-01-01T10:00:00',
  secret: false,
  orderIndex: 2,
  lineCount: 12,
};

describe('CragsService', () => {
  let service: CragsService;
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
    service = TestBed.inject(CragsService);
    httpMock = TestBed.inject(HttpTestingController);
    api = TestBed.inject(ApiService);
    store = TestBed.inject(MockStore);
    vi.spyOn(store, 'dispatch');
  });

  afterEach(() => httpMock.verify());

  it('uses the server crag routes', () => {
    expect(api.crags.getList()).toMatch(/\/api\/crags$/);
    expect(api.crags.getDetail('a')).toMatch(/\/api\/crags\/a$/);
    expect(api.crags.getGrades('a')).toMatch(/\/api\/crags\/a\/grades$/);
    expect(api.crags.updateOrder()).toMatch(/\/api\/crags\/update-order$/);
    expect(api.crags.findByName()).toMatch(/\/api\/crags\/find-by-name$/);
    expect(api.sectors.getSeason('a')).toMatch(/\/api\/crags\/a\/season$/);
  });

  it('creates a crag, reloads menus and deserializes the result', () => {
    const crag = Crag.deserialize(cragPayload);
    let result: Crag | undefined;
    service.createCrag(crag).subscribe((c) => (result = c));

    const req = httpMock.expectOne(api.crags.create());
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(Crag.serialize(crag));
    req.flush(cragPayload);

    expect(result).toBeInstanceOf(Crag);
    expect(result!.routerLink).toBe('/topo/my-crag');
    expect(result!.rulesUpdatedAt).toEqual(new Date('2026-01-01T10:00:00Z'));
    expect(store.dispatch).toHaveBeenCalledWith(reloadMenus());
  });

  it('does not reload menus when creation fails', () => {
    service.createCrag(Crag.deserialize(cragPayload)).subscribe({
      error: () => undefined,
    });
    httpMock
      .expectOne(api.crags.create())
      .flush(null, { status: 400, statusText: 'Bad Request' });
    expect(store.dispatch).not.toHaveBeenCalled();
  });

  it('lists crags', () => {
    let result: Crag[] = [];
    service.getCrags().subscribe((c) => (result = c));
    const req = httpMock.expectOne(api.crags.getList());
    expect(req.request.method).toBe('GET');
    req.flush([cragPayload, { ...cragPayload, id: 'c2', slug: 'other' }]);
    expect(result.map((c) => c.slug)).toEqual(['my-crag', 'other']);
    expect(result[0]).toBeInstanceOf(Crag);
  });

  it('finds by name with an optional excludeId', () => {
    service.findByName('Wall').subscribe();
    let req = httpMock.expectOne((r) => r.url === api.crags.findByName());
    expect(req.request.params.keys()).toEqual(['name']);
    expect(req.request.params.get('name')).toBe('Wall');
    req.flush([]);

    service.findByName('Wall', 'c1').subscribe();
    req = httpMock.expectOne((r) => r.url === api.crags.findByName());
    expect(req.request.params.get('excludeId')).toBe('c1');
    req.flush([cragPayload]);
  });

  it('loads one crag', () => {
    let result: Crag | undefined;
    service.getCrag('my-crag').subscribe((c) => (result = c));
    httpMock.expectOne(api.crags.getDetail('my-crag')).flush(cragPayload);
    expect(result!.name).toBe('My Crag');
  });

  it('updates a crag by slug', () => {
    const crag = Crag.deserialize(cragPayload);
    crag.name = 'Renamed';
    service.updateCrag(crag).subscribe();
    const req = httpMock.expectOne(api.crags.update('my-crag'));
    expect(req.request.method).toBe('PUT');
    expect(req.request.body.name).toBe('Renamed');
    req.flush(cragPayload);
    expect(store.dispatch).toHaveBeenCalledWith(reloadMenus());
  });

  it('deletes a crag and reloads menus', () => {
    let result: null | undefined;
    service
      .deleteCrag(Crag.deserialize(cragPayload))
      .subscribe((r) => (result = r));
    const req = httpMock.expectOne(api.crags.delete('my-crag'));
    expect(req.request.method).toBe('DELETE');
    req.flush(null);
    expect(result).toBeNull();
    expect(store.dispatch).toHaveBeenCalledWith(reloadMenus());
  });

  it('updates the crag order', () => {
    const order = { c1: 0, c2: 1 };
    service.updateCragOrder(order).subscribe();
    const req = httpMock.expectOne(api.crags.updateOrder());
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual(order);
    req.flush(null);
    expect(store.dispatch).toHaveBeenCalledWith(reloadMenus());
  });

  it('loads grades and the season', () => {
    const grades = { BOULDER: { FB: { 1: 2 } } };
    let gradeResult: unknown;
    service.getCragGrades('my-crag').subscribe((g) => (gradeResult = g));
    httpMock.expectOne(api.crags.getGrades('my-crag')).flush(grades);
    expect(gradeResult).toEqual(grades);

    service.getSeason('my-crag').subscribe();
    const req = httpMock.expectOne(api.sectors.getSeason('my-crag'));
    expect(req.request.method).toBe('GET');
    req.flush({});
  });
});
