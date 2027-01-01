import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ClosureState } from '../../models/closure-state';
import { ApiService } from '../core/api.service';
import { ClosureStateService } from './closure-state.service';

describe('ClosureStateService', () => {
  let service: ClosureStateService;
  let backend: HttpTestingController;
  let url: string;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ClosureStateService);
    backend = TestBed.inject(HttpTestingController);
    url = TestBed.inject(ApiService).crags.getClosureState('crag-a');
  });

  afterEach(() => backend.verify());

  it('loads the closure state again after it was changed', () => {
    const states: ClosureState[] = [];
    service.getCragClosureState('crag-a').subscribe((s) => states.push(s));
    backend.expectOne(url).flush({ closed: false });

    // The crag is closed in the meantime, e.g. in the crag form.
    service.getCragClosureState('crag-a').subscribe((s) => states.push(s));
    backend.expectOne(url).flush({ closed: true });

    expect(states.map((state) => state.closed)).toEqual([false, true]);
  });

  it('shares one request between callers that ask at the same time', () => {
    const states: ClosureState[] = [];
    service.getCragClosureState('crag-a').subscribe((s) => states.push(s));
    service.getCragClosureState('crag-a').subscribe((s) => states.push(s));

    backend.expectOne(url).flush({ closed: true });

    expect(states.map((state) => state.closed)).toEqual([true, true]);
  });

  it('retries after a failed request', () => {
    let failed = false;
    service
      .getCragClosureState('crag-a')
      .subscribe({ error: () => (failed = true) });
    backend.expectOne(url).flush(null, { status: 500, statusText: 'Error' });
    expect(failed).toBe(true);

    const states: ClosureState[] = [];
    service.getCragClosureState('crag-a').subscribe((s) => states.push(s));
    backend.expectOne(url).flush({ closed: true });

    expect(states.map((state) => state.closed)).toEqual([true]);
  });
});
