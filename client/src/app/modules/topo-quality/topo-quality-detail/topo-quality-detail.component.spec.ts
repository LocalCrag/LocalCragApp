import { TestBed, ComponentFixture } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, ParamMap } from '@angular/router';
import { BehaviorSubject, of, throwError, config, Subject } from 'rxjs';
import type { Mock } from 'vitest';
import { TopoQualityDetail } from '../../../models/topo-quality';
import { TopoQualityService } from '../../../services/crud/topo-quality.service';
import { TopoQualityDetailComponent } from './topo-quality-detail.component';
import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationInitStatus, NO_ERRORS_SCHEMA } from '@angular/core';
import { TranslocoTestingModule, TranslocoDirective } from '@jsverse/transloco';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

describe('TopoQualityDetailComponent', () => {
  let component: TopoQualityDetailComponent;
  let queryParamMap: BehaviorSubject<ParamMap>;
  let detail: Mock;

  beforeEach(() => {
    queryParamMap = new BehaviorSubject(convertToParamMap({}));
    detail = vi.fn();
    TestBed.configureTestingModule({
      imports: [TopoQualityDetailComponent],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ cragSlug: 'secret-crag' })),
            queryParamMap,
            data: of({ level: 'crag' }),
          },
        },
        { provide: TopoQualityService, useValue: { detail } },
      ],
    });
    // Only the state that the template renders from is under test.
    TestBed.overrideComponent(TopoQualityDetailComponent, {
      set: { template: '', imports: [] },
    });
  });

  it('drops the previous report when a reload fails', () => {
    const report = { name: 'Secret crag' } as TopoQualityDetail;
    detail.mockReturnValueOnce(of(report));
    const fixture = TestBed.createComponent(TopoQualityDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    expect(component.detail()).toBe(report);
    expect(component.failed()).toBe(false);

    // Switching on "Exclude secret spots" makes the server answer 404.
    detail.mockReturnValueOnce(throwError(() => new Error('404')));
    queryParamMap.next(convertToParamMap({ excludeSecret: 'true' }));

    expect(detail).toHaveBeenLastCalledWith(
      'crag',
      { cragSlug: 'secret-crag', sectorSlug: undefined, areaSlug: undefined },
      true,
    );
    expect(component.failed()).toBe(true);
    expect(component.loading).toBe(false);
    expect(component.detail()).toBeNull();
  });

  it('shows the report again when a later load succeeds', () => {
    const report = { name: 'Secret crag' } as TopoQualityDetail;
    detail.mockReturnValueOnce(throwError(() => new Error('404')));
    const fixture = TestBed.createComponent(TopoQualityDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    expect(component.failed()).toBe(true);

    detail.mockReturnValueOnce(of(report));
    queryParamMap.next(convertToParamMap({}));

    expect(component.failed()).toBe(false);
    expect(component.detail()).toBe(report);
  });
});

describe('TopoQualityDetailComponent rendered', () => {
  let fixture: ComponentFixture<TopoQualityDetailComponent>;
  let requests: Subject<unknown>[];
  let onUnhandledError: Mock;

  /** A request that the test answers later. */
  function request(): Subject<unknown> {
    const subject = new Subject<unknown>();
    requests.push(subject);
    return subject;
  }

  beforeEach(async () => {
    requests = [];
    onUnhandledError = vi.fn();
    config.onUnhandledError = onUnhandledError;
    await TestBed.configureTestingModule({
      imports: [
        TopoQualityDetailComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ cragSlug: 'a-crag' })),
            queryParamMap: of(convertToParamMap({})),
            data: of({ level: 'crag' }),
          },
        },
        { provide: TopoQualityService, useValue: { detail: () => request() } },
      ],
    })
      // The children are not under test.
      .overrideComponent(TopoQualityDetailComponent, {
        set: {
          imports: [LoadErrorComponent, TranslocoDirective],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(TopoQualityDetailComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    config.onUnhandledError = null;
  });

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function shown() {
    return {
      skeleton: !!element().querySelector('[hlmSkeleton]'),
      error: !!element().querySelector('[data-cy="load-error"]'),
      content: !!element().querySelector('.quality-detail-title'),
    };
  }

  it('offers to try again when the report cannot be loaded', async () => {
    expect(shown()).toEqual({ skeleton: false, error: false, content: false });

    requests[0].error(new HttpErrorResponse({ status: 500 }));
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    expect(onUnhandledError).not.toHaveBeenCalled();
    expect(shown()).toEqual({ skeleton: false, error: true, content: false });

    element()
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual({ skeleton: false, error: false, content: false });

    requests[1].next({
      level: 'crag',
      name: 'A crag',
      earned: 1,
      max: 2,
      bonus: 0,
      percent: 50,
      tier: 'low',
      checks: [],
    });
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: false, error: false, content: true });
  });
});
