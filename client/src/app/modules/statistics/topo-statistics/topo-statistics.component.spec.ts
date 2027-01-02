import { signal, ApplicationInitStatus, NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, ParamMap } from '@angular/router';
import {
  TranslocoService,
  TranslocoTestingModule,
  TranslocoDirective,
} from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { BehaviorSubject, of, throwError, config, Subject } from 'rxjs';
import type { Mock } from 'vitest';
import { ObjectType } from '../../../models/object';
import { ThemeService } from '../../../services/core/theme.service';
import { AreasService } from '../../../services/crud/areas.service';
import { CragsService } from '../../../services/crud/crags.service';
import { RegionService } from '../../../services/crud/region.service';
import { ScalesService } from '../../../services/crud/scales.service';
import { SectorsService } from '../../../services/crud/sectors.service';
import { TopoStatisticsService } from '../../../services/crud/topo-statistics.service';
import { TopoStatisticsComponent } from './topo-statistics.component';
import { HttpErrorResponse } from '@angular/common/http';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { HlmSkeleton } from '@spartan-ng/helm/skeleton';
import { LineGradePipe } from '../../shared/pipes/line-grade.pipe';

describe('TopoStatisticsComponent', () => {
  let fixture: ComponentFixture<TopoStatisticsComponent>;
  let component: TopoStatisticsComponent;
  let params: BehaviorSubject<ParamMap>;
  let get: Mock;

  const stats = {
    ratings: { count: 0, distribution: {} },
    heatmap: [],
  };

  beforeEach(() => {
    params = new BehaviorSubject(convertToParamMap({ 'crag-slug': 'crag-a' }));
    get = vi.fn();

    TestBed.configureTestingModule({
      imports: [TopoStatisticsComponent],
      providers: [
        provideMockStore({ initialState: { instanceSettings: {} } }),
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ objectType: ObjectType.Crag }),
            parent: { parent: { paramMap: params } },
          },
        },
        {
          provide: TranslocoService,
          useValue: {
            langChanges$: of('en'),
            translate: (key: string) => key,
            getActiveLang: () => 'en',
          },
        },
        { provide: ThemeService, useValue: { isDarkMode: signal(false) } },
        { provide: TopoStatisticsService, useValue: { get } },
        { provide: RegionService, useValue: {} },
        { provide: CragsService, useValue: { getCragGrades: () => of({}) } },
        { provide: SectorsService, useValue: {} },
        { provide: AreasService, useValue: {} },
        { provide: ScalesService, useValue: {} },
      ],
    });
    // Only the loading of the statistics is under test, not the charts.
    TestBed.overrideComponent(TopoStatisticsComponent, {
      set: { template: '', imports: [] },
    });
  });

  function render() {
    fixture = TestBed.createComponent(TopoStatisticsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('shows the error state when the statistics fail to load', () => {
    get.mockReturnValue(throwError(() => new Error('500')));

    render();

    expect(component.failed()).toBe(true);
    expect(component.loading()).toBe(false);
  });

  it('loads the statistics of the next spot after a failed request', () => {
    get.mockReturnValue(throwError(() => new Error('500')));
    render();
    get.mockReturnValue(of(stats));

    params.next(convertToParamMap({ 'crag-slug': 'crag-b' }));

    expect(get).toHaveBeenLastCalledWith('crag', 'crag-b');
    expect(component.failed()).toBe(false);
    expect(component.loading()).toBe(false);
    expect(component.stats()).toBe(stats);
  });

  it('drops the statistics of the spot shown before when the next request fails', () => {
    get.mockReturnValue(of(stats));
    render();
    get.mockReturnValue(throwError(() => new Error('500')));

    params.next(convertToParamMap({ 'crag-slug': 'crag-b' }));

    expect(component.failed()).toBe(true);
    expect(component.stats()).toBeNull();
  });
});

describe('TopoStatisticsComponent rendered', () => {
  let fixture: ComponentFixture<TopoStatisticsComponent>;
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
        TopoStatisticsComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({ initialState: { instanceSettings: {} } }),
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ objectType: ObjectType.Crag }),
            parent: {
              parent: {
                paramMap: of(convertToParamMap({ 'crag-slug': 'crag-a' })),
              },
            },
          },
        },
        { provide: ThemeService, useValue: { isDarkMode: signal(false) } },
        { provide: TopoStatisticsService, useValue: { get: () => request() } },
        { provide: RegionService, useValue: {} },
        { provide: CragsService, useValue: { getCragGrades: () => of({}) } },
        { provide: SectorsService, useValue: {} },
        { provide: AreasService, useValue: {} },
        { provide: ScalesService, useValue: {} },
      ],
    })
      // The children are not under test.
      .overrideComponent(TopoStatisticsComponent, {
        set: {
          imports: [
            LoadErrorComponent,
            TranslocoDirective,
            HlmSkeleton,
            LineGradePipe,
          ],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(TopoStatisticsComponent);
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
      content: !!element().querySelector('.stat-value'),
    };
  }

  it('offers to try again when the statistics cannot be loaded', async () => {
    expect(shown()).toEqual({ skeleton: true, error: false, content: false });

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
    expect(shown()).toEqual({ skeleton: true, error: false, content: false });

    requests[1].next({
      coverage: {
        totalLines: 3,
        projects: 1,
        totalAscents: 2,
        distinctClimbers: 1,
      },
      flash: { count: 0, percent: 0 },
      consensus: { softCount: 0, softPercent: 0, hardCount: 0, hardPercent: 0 },
      social: { comments: 0, galleryImages: 0 },
      wishlist: { wantedLines: [] },
      ratings: { count: 0, distribution: {} },
      heatmap: [],
      gradeVotes: null,
      popularLines: [],
      ascentsPerYear: [],
      firstAscentsPerYear: [],
      firstAscentsUndated: 0,
      myCompletion: null,
    });
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: false, error: false, content: true });
  });
});
