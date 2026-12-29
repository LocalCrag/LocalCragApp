import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Observable } from 'rxjs';
import { Area } from '../../models/area';
import { Crag } from '../../models/crag';
import { Line } from '../../models/line';
import { Sector } from '../../models/sector';
import { TopoImage } from '../../models/topo-image';
import { ApiService } from '../core/api.service';
import { ArchiveService } from './archive.service';

describe('ArchiveService', () => {
  let service: ArchiveService;
  let httpMock: HttpTestingController;
  let api: ApiService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ArchiveService);
    httpMock = TestBed.inject(HttpTestingController);
    api = TestBed.inject(ApiService);
  });

  afterEach(() => httpMock.verify());

  function expectPut(call: Observable<object>, body: object): void {
    call.subscribe();
    const req = httpMock.expectOne(api.archive.setArchived());
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual(body);
    req.flush(null);
  }

  const slugged = <T extends { slug: string }>(model: T): T => {
    model.slug = 'the-slug';
    return model;
  };

  it('sends the line archive state from its publication status', () => {
    const line = slugged(new Line());
    line.publicationStatus = 'archived';
    expectPut(service.changeLineArchived(line), {
      type: 'LINE',
      slug: 'the-slug',
      value: true,
    });
    line.publicationStatus = 'published';
    expectPut(service.changeLineArchived(line), {
      type: 'LINE',
      slug: 'the-slug',
      value: false,
    });
  });

  it('identifies topo images by id and cascades by default', () => {
    const image = new TopoImage();
    image.id = 'img-1';
    image.publicationStatus = 'archived';
    expectPut(service.changeTopoImageArchived(image), {
      type: 'TOPO_IMAGE',
      slug: 'img-1',
      value: true,
      cascade: true,
    });
    expectPut(service.changeTopoImageArchived(image, false), {
      type: 'TOPO_IMAGE',
      slug: 'img-1',
      value: true,
      cascade: false,
    });
  });

  it.each([
    ['AREA', () => slugged(new Area()), 'setAreaArchived', 'restoreArea'],
    [
      'SECTOR',
      () => slugged(new Sector()),
      'setSectorArchived',
      'restoreSector',
    ],
    ['CRAG', () => slugged(new Crag()), 'setCragArchived', 'restoreCrag'],
  ] as const)('archives and restores a %s', (type, make, archive, restore) => {
    const model = make();
    const call = (name: string, arg: unknown) =>
      (
        service as unknown as Record<string, (m: unknown) => Observable<object>>
      )[name](arg);
    expectPut(call(archive, model), { type, slug: 'the-slug', value: true });
    expectPut(call(restore, model), { type, slug: 'the-slug', value: false });
  });
});
