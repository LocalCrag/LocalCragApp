import {
  HTTP_INTERCEPTORS,
  HttpClient,
  HttpContext,
  provideHttpClient,
  withInterceptorsFromDi,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { ErrorHandlerService } from '../../services/core/error-handler.service';
import { CONNECTIVITY_PROBE } from '../http-context/connectivity-probe.context';
import { ErrorHandlerInterceptor } from './error.interceptor';

describe('ErrorHandlerInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let errorHandler: {
    handleHttpError: ReturnType<typeof vi.fn>;
    handleHttpSuccess: ReturnType<typeof vi.fn>;
  };
  const url = '/api/me';

  beforeEach(() => {
    errorHandler = { handleHttpError: vi.fn(), handleHttpSuccess: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        { provide: ErrorHandlerService, useValue: errorHandler },
        {
          provide: HTTP_INTERCEPTORS,
          useClass: ErrorHandlerInterceptor,
          multi: true,
        },
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('clears the offline state after a successful response', () => {
    const received: unknown[] = [];
    http.get(url).subscribe((body) => received.push(body));

    backend.expectOne(url).flush({ ok: true });

    expect(errorHandler.handleHttpSuccess).toHaveBeenCalledTimes(1);
    expect(errorHandler.handleHttpError).not.toHaveBeenCalled();
    expect(received).toEqual([{ ok: true }]);
  });

  it('reports a network failure and still passes the error on', () => {
    const errors: unknown[] = [];
    http.get(url).subscribe({ error: (error) => errors.push(error) });

    backend.expectOne(url).error(new ProgressEvent('error'), { status: 0 });

    expect(errorHandler.handleHttpError).toHaveBeenCalledTimes(1);
    expect(errorHandler.handleHttpError.mock.calls[0][0].status).toBe(0);
    expect(errorHandler.handleHttpSuccess).not.toHaveBeenCalled();
    expect(errors).toHaveLength(1);
  });

  it('reports server errors with their status', () => {
    const errors: unknown[] = [];
    http.get(url).subscribe({ error: (error) => errors.push(error) });

    backend
      .expectOne(url)
      .flush({ message: 'nope' }, { status: 500, statusText: 'Server Error' });

    expect(errorHandler.handleHttpError).toHaveBeenCalledTimes(1);
    expect(errorHandler.handleHttpError.mock.calls[0][0].status).toBe(500);
    expect(errors).toHaveLength(1);
  });

  it('does not report failed connectivity probes', () => {
    const errors: unknown[] = [];
    http
      .get(url, { context: new HttpContext().set(CONNECTIVITY_PROBE, true) })
      .subscribe({ error: (error) => errors.push(error) });

    backend.expectOne(url).error(new ProgressEvent('error'), { status: 0 });

    expect(errorHandler.handleHttpError).not.toHaveBeenCalled();
    expect(errors).toHaveLength(1);
  });

  it('clears the offline state when a probe succeeds', () => {
    http
      .get(url, { context: new HttpContext().set(CONNECTIVITY_PROBE, true) })
      .subscribe();

    backend.expectOne(url).flush({});

    expect(errorHandler.handleHttpSuccess).toHaveBeenCalledTimes(1);
  });
});
