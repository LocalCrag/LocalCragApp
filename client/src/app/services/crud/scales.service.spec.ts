import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApiService } from '../core/api.service';
import { LineType } from '../../enums/line-type';
import { FullScale, Scale } from '../../models/scale';
import { ScalesService } from './scales.service';

// The scale cache is module-level, so every test uses its own scale names.
let counter = 0;
function uniqueName(prefix: string): string {
  counter += 1;
  return `${prefix} ${counter}`;
}

function scalePayload(
  name: string,
  type = LineType.BOULDER,
  isDefault = false,
) {
  return {
    type,
    name,
    isDefault,
    grades: [
      { name: '6A', value: 10 },
      { name: '6B', value: 12 },
    ],
    gradeBrackets: {
      stackedChartBrackets: [],
      barChartBrackets: [],
      showDiagrams: false,
    },
  };
}

describe('ScalesService', () => {
  let service: ScalesService;
  let httpMock: HttpTestingController;
  let api: ApiService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ScalesService);
    httpMock = TestBed.inject(HttpTestingController);
    api = TestBed.inject(ApiService);
  });

  afterEach(() => httpMock.verify());

  it('encodes the scale name as one path segment', () => {
    expect(api.scales.get(LineType.SPORT, 'UIAA/Saxon')).toMatch(
      /\/api\/scales\/SPORT\/UIAA%2FSaxon$/,
    );
    expect(api.scales.setDefault(LineType.TRAD, 'YDS')).toMatch(
      /\/api\/scales\/TRAD\/YDS\/default$/,
    );
  });

  it('loads a scale once and serves later calls from the cache', () => {
    const name = uniqueName('FB');
    let first: FullScale | undefined;
    service.getScale(LineType.BOULDER, name).subscribe((s) => (first = s));
    httpMock
      .expectOne(api.scales.get(LineType.BOULDER, name))
      .flush(scalePayload(name));
    expect(first).toBeInstanceOf(Scale);
    expect(first!.lineType).toBe(LineType.BOULDER);

    let second: FullScale | undefined;
    service.getScale(LineType.BOULDER, name).subscribe((s) => (second = s));
    httpMock.expectNone(api.scales.get(LineType.BOULDER, name));
    expect(second).toBe(first);
  });

  it('shares one request between parallel callers', () => {
    const name = uniqueName('FB');
    const results: FullScale[] = [];
    service.getScale(LineType.BOULDER, name).subscribe((s) => results.push(s));
    service.getScale(LineType.BOULDER, name).subscribe((s) => results.push(s));
    httpMock
      .expectOne(api.scales.get(LineType.BOULDER, name))
      .flush(scalePayload(name));
    expect(results.length).toBe(2);
    expect(results[0]).toBe(results[1]);
  });

  it('retries after a failed request', () => {
    const name = uniqueName('FB');
    service.getScale(LineType.BOULDER, name).subscribe({ error: () => null });
    httpMock
      .expectOne(api.scales.get(LineType.BOULDER, name))
      .flush(null, { status: 500, statusText: 'Server Error' });

    service.getScale(LineType.BOULDER, name).subscribe({ error: () => null });
    httpMock
      .expectOne(api.scales.get(LineType.BOULDER, name))
      .flush(scalePayload(name));
  });

  it('maps grade values to names', () => {
    const name = uniqueName('FB');
    let label: string | undefined;
    service
      .gradeNameByValue(LineType.BOULDER, name, 12)
      .subscribe((l) => (label = l));
    httpMock
      .expectOne(api.scales.get(LineType.BOULDER, name))
      .flush(scalePayload(name));
    expect(label).toBe('6B');

    let map: Record<number, string> | undefined;
    service
      .gradeNameByValueMap(LineType.BOULDER, name)
      .subscribe((m) => (map = m));
    expect(map).toEqual({ 10: '6A', 12: '6B' });
  });

  it('returns an empty grade name for incomplete input without a request', () => {
    const labels: string[] = [];
    service.gradeNameByValue().subscribe((l) => labels.push(l));
    service
      .gradeNameByValue(LineType.BOULDER, 'FB', undefined)
      .subscribe((l) => labels.push(l));
    expect(labels).toEqual(['', '']);
  });

  it('lists scales', () => {
    let result: Scale[] = [];
    service.getScales().subscribe((s) => (result = s));
    const req = httpMock.expectOne(api.scales.getList());
    expect(req.request.method).toBe('GET');
    req.flush([scalePayload('FB'), scalePayload('UIAA', LineType.SPORT)]);
    expect(result.map((s) => [s.lineType, s.name])).toEqual([
      ['BOULDER', 'FB'],
      ['SPORT', 'UIAA'],
    ]);
  });

  it('creates and updates scales and refreshes the cache', () => {
    const name = uniqueName('New');
    const scale = Scale.deserialize(scalePayload(name));
    service.createScale(scale).subscribe();
    const post = httpMock.expectOne(api.scales.create());
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toEqual({
      type: 'BOULDER',
      name,
      grades: scale.grades,
      gradeBrackets: scale.gradeBrackets,
    });
    post.flush(scalePayload(name));

    let label: string | undefined;
    service
      .gradeNameByValue(LineType.BOULDER, name, 10)
      .subscribe((l) => (label = l));
    expect(label).toBe('6A');

    service.updateScale(scale).subscribe();
    const put = httpMock.expectOne(api.scales.update(LineType.BOULDER, name));
    expect(put.request.method).toBe('PUT');
    put.flush({ ...scalePayload(name), grades: [{ name: '7A', value: 10 }] });
    service
      .gradeNameByValue(LineType.BOULDER, name, 10)
      .subscribe((l) => (label = l));
    expect(label).toBe('7A');
  });

  it('moves the default flag to the new default scale', () => {
    const oldName = uniqueName('Old default');
    const newName = uniqueName('New default');
    let oldScale: FullScale | undefined;
    service.getScale(LineType.TRAD, oldName).subscribe((s) => (oldScale = s));
    httpMock
      .expectOne(api.scales.get(LineType.TRAD, oldName))
      .flush(scalePayload(oldName, LineType.TRAD, true));

    service
      .setDefault(Scale.deserialize(scalePayload(newName, LineType.TRAD)))
      .subscribe();
    const req = httpMock.expectOne(
      api.scales.setDefault(LineType.TRAD, newName),
    );
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({});
    req.flush(scalePayload(newName, LineType.TRAD, true));

    expect(oldScale!.isDefault).toBe(false);
    let newScale: FullScale | undefined;
    service.getScale(LineType.TRAD, newName).subscribe((s) => (newScale = s));
    expect(newScale!.isDefault).toBe(true);
  });

  it('drops a deleted scale from the cache', () => {
    const name = uniqueName('Gone');
    service.getScale(LineType.SPORT, name).subscribe();
    httpMock
      .expectOne(api.scales.get(LineType.SPORT, name))
      .flush(scalePayload(name, LineType.SPORT));

    let result: null | undefined;
    service
      .deleteScale(Scale.deserialize(scalePayload(name, LineType.SPORT)))
      .subscribe((r) => (result = r));
    const del = httpMock.expectOne(api.scales.delete(LineType.SPORT, name));
    expect(del.request.method).toBe('DELETE');
    del.flush(null);
    expect(result).toBeNull();

    service.getScale(LineType.SPORT, name).subscribe();
    httpMock
      .expectOne(api.scales.get(LineType.SPORT, name))
      .flush(scalePayload(name, LineType.SPORT));
  });
});
