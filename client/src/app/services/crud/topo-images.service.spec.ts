import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApiService } from '../core/api.service';
import { Paginated } from '../../models/paginated';
import { TopoImage } from '../../models/topo-image';
import { TopoImagesService } from './topo-images.service';

const topoImagePayload = {
  id: 't1',
  orderIndex: 0,
  title: 'Main face',
  description: null,
  image: { id: 'f1', filename: 'f1.jpg', width: 100, height: 50 },
  mapMarkers: [],
  linePaths: [],
};

describe('TopoImagesService', () => {
  let service: TopoImagesService;
  let httpMock: HttpTestingController;
  let api: ApiService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(TopoImagesService);
    httpMock = TestBed.inject(HttpTestingController);
    api = TestBed.inject(ApiService);
  });

  afterEach(() => httpMock.verify());

  it('uses the server topo image routes', () => {
    expect(api.topoImages.add('a')).toMatch(/\/api\/areas\/a\/topo-images$/);
    expect(api.topoImages.getDetail('t')).toMatch(/\/api\/topo-images\/t$/);
    expect(api.topoImages.move('t')).toMatch(/\/api\/topo-images\/t\/move$/);
    expect(api.topoImages.updateOrder('a')).toMatch(
      /\/api\/areas\/a\/topo-images\/update-order$/,
    );
  });

  it('adds a topo image with the file id', () => {
    const topoImage = TopoImage.deserialize(topoImagePayload);
    let result: TopoImage | undefined;
    service.addTopoImage(topoImage, 'area-1').subscribe((t) => (result = t));
    const req = httpMock.expectOne(api.topoImages.add('area-1'));
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      image: 'f1',
      mapMarkers: [],
      title: 'Main face',
      description: null,
    });
    req.flush(topoImagePayload);
    expect(result).toBeInstanceOf(TopoImage);
    expect(result!.image.id).toBe('f1');
  });

  it('updates a topo image by id', () => {
    const topoImage = TopoImage.deserialize(topoImagePayload);
    service.updateTopoImage(topoImage).subscribe();
    const req = httpMock.expectOne(api.topoImages.update('t1'));
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual(TopoImage.serialize(topoImage));
    req.flush(topoImagePayload);
  });

  it('lists topo images with and without params', () => {
    let result: TopoImage[] = [];
    service.getTopoImages('area-1').subscribe((t) => (result = t));
    const plain = httpMock.expectOne(api.topoImages.getList('area-1'));
    expect(plain.request.params.keys()).toEqual([]);
    plain.flush([topoImagePayload]);
    expect(result[0]).toBeInstanceOf(TopoImage);

    service.getTopoImages('area-1', { archived: true }).subscribe();
    const filtered = httpMock.expectOne(
      (r) => r.url === api.topoImages.getList('area-1'),
    );
    expect(filtered.request.params.get('archived')).toBe('true');
    filtered.flush([]);
  });

  it('pages topo images', () => {
    let result: Paginated<TopoImage> | undefined;
    service
      .getTopoImagesPaginated('area-1', { page: 3, per_page: 20 })
      .subscribe((p) => (result = p));
    const req = httpMock.expectOne(
      (r) => r.url === api.topoImages.getList('area-1'),
    );
    expect(req.request.params.get('page')).toBe('3');
    expect(req.request.params.get('per_page')).toBe('20');
    req.flush({ items: [topoImagePayload], hasNext: false });
    expect(result!.items[0]).toBeInstanceOf(TopoImage);
    expect(result!.hasNext).toBe(false);
  });

  it('loads and deletes a topo image by id', () => {
    service.getTopoImage('t1').subscribe();
    httpMock.expectOne(api.topoImages.getDetail('t1')).flush(topoImagePayload);

    let deleted: null | undefined;
    service
      .deleteTopoImage('area-1', TopoImage.deserialize(topoImagePayload))
      .subscribe((r) => (deleted = r));
    const del = httpMock.expectOne(api.topoImages.delete('t1'));
    expect(del.request.method).toBe('DELETE');
    del.flush(null);
    expect(deleted).toBeNull();
  });

  it('updates the order and moves a topo image', () => {
    service.updateTopoImageOrder({ t1: 1 }, 'area-1').subscribe();
    const order = httpMock.expectOne(api.topoImages.updateOrder('area-1'));
    expect(order.request.method).toBe('PUT');
    expect(order.request.body).toEqual({ t1: 1 });
    order.flush(null);

    service.moveTopImage('t1', 'a2').subscribe();
    const move = httpMock.expectOne(api.topoImages.move('t1'));
    expect(move.request.method).toBe('PUT');
    expect(move.request.body).toEqual({ areaId: 'a2' });
    move.flush(topoImagePayload);
  });
});
