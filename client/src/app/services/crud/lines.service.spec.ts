import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApiService } from '../core/api.service';
import { Line } from '../../models/line';
import { Paginated } from '../../models/paginated';
import { Video } from '../../models/video';
import { LinesService } from './lines.service';

const linePayload = {
  id: 'l1',
  slug: 'the-line',
  name: 'The Line',
  type: 'BOULDER',
  gradeScale: 'FB',
  authorGradeValue: 10,
  userGradeValue: 11,
};

describe('LinesService', () => {
  let service: LinesService;
  let httpMock: HttpTestingController;
  let api: ApiService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(LinesService);
    httpMock = TestBed.inject(HttpTestingController);
    api = TestBed.inject(ApiService);
  });

  afterEach(() => httpMock.verify());

  it('uses the server line routes', () => {
    expect(api.lines.create('a')).toMatch(/\/api\/areas\/a\/lines$/);
    expect(api.lines.getListForLineEditor('a')).toMatch(
      /\/api\/lines\/for-line-editor\/a$/,
    );
    expect(api.lines.video('l', 'v')).toMatch(/\/api\/lines\/l\/videos\/v$/);
    expect(api.lines.move('l')).toMatch(/\/api\/lines\/l\/move$/);
  });

  it('creates a line in an area', () => {
    const line = Line.deserialize(linePayload);
    let result: Line | undefined;
    service.createLine(line, 'area-1').subscribe((l) => (result = l));
    const req = httpMock.expectOne(api.lines.create('area-1'));
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(Line.serialize(line));
    req.flush(linePayload);
    expect(result).toBeInstanceOf(Line);
    expect(result!.slug).toBe('the-line');
  });

  it('pages lines with query params and drops empty ones', () => {
    let result: Paginated<Line> | undefined;
    service
      .getLines({ page: 2, min_grade: 0, crag_slug: null, archived: false })
      .subscribe((p) => (result = p));
    const req = httpMock.expectOne((r) => r.url === api.lines.getList());
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('min_grade')).toBe('0');
    expect(req.request.params.get('archived')).toBe('false');
    expect(req.request.params.has('crag_slug')).toBe(false);
    req.flush({ items: [linePayload], hasNext: true });
    expect(result!.hasNext).toBe(true);
    expect(result!.items[0]).toBeInstanceOf(Line);
  });

  it('lists lines for the line editor', () => {
    let result: Line[] = [];
    service.getLinesForLineEditor('area-1').subscribe((l) => (result = l));
    httpMock
      .expectOne(api.lines.getListForLineEditor('area-1'))
      .flush([linePayload]);
    expect(result[0]).toBeInstanceOf(Line);
  });

  it('finds by name', () => {
    service.findByName('The Line', 'l9').subscribe();
    const req = httpMock.expectOne((r) => r.url === api.lines.findByName());
    expect(req.request.params.get('name')).toBe('The Line');
    expect(req.request.params.get('excludeId')).toBe('l9');
    req.flush([]);
  });

  it('loads, updates and deletes a line by slug', () => {
    service.getLine('the-line').subscribe();
    httpMock.expectOne(api.lines.getDetail('the-line')).flush(linePayload);

    const line = Line.deserialize(linePayload);
    service.updateLine(line).subscribe();
    const put = httpMock.expectOne(api.lines.update('the-line'));
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual(Line.serialize(line));
    put.flush(linePayload);

    let deleted: null | undefined;
    service.deleteLine(line).subscribe((r) => (deleted = r));
    const del = httpMock.expectOne(api.lines.delete('the-line'));
    expect(del.request.method).toBe('DELETE');
    del.flush(null);
    expect(deleted).toBeNull();
  });

  it('adds, replaces and removes line videos', () => {
    const video = new Video();
    video.url = 'https://youtu.be/abc';
    video.title = '';

    service.addLineVideo('the-line', video).subscribe();
    const post = httpMock.expectOne(api.lines.addVideo('the-line'));
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toEqual(Video.serialize(video));
    expect(post.request.body.title).toBe('Video');
    post.flush(linePayload);

    service.updateLineVideo('the-line', 'v1', video).subscribe();
    const put = httpMock.expectOne(api.lines.video('the-line', 'v1'));
    expect(put.request.method).toBe('PUT');
    put.flush(linePayload);

    let result: Line | undefined;
    service.deleteLineVideo('the-line', 'v1').subscribe((l) => (result = l));
    const del = httpMock.expectOne(api.lines.video('the-line', 'v1'));
    expect(del.request.method).toBe('DELETE');
    del.flush(linePayload);
    expect(result).toBeInstanceOf(Line);
  });

  it('moves a line to another area', () => {
    service.moveLine('the-line', 'a2').subscribe();
    const req = httpMock.expectOne(api.lines.move('the-line'));
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ areaId: 'a2' });
    req.flush(linePayload);
  });
});
