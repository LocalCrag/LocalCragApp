import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { config, Observable, of, throwError, Subject, NEVER } from 'rxjs';
import type { Mock } from 'vitest';
import { Sector } from '../../../models/sector';
import { SectorsService } from '../../../services/crud/sectors.service';
import { SectorInfoComponent } from './sector-info.component';
import { ApplicationInitStatus, NO_ERRORS_SCHEMA } from '@angular/core';
import { TranslocoTestingModule, TranslocoDirective } from '@jsverse/transloco';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { HlmSkeleton } from '@spartan-ng/helm/skeleton';
import { SanitizeHtmlPipe } from '../../shared/pipes/sanitize-html.pipe';

// The map of the real template is not rendered; this only keeps MapLibre from
// loading in the test environment.
vi.mock('maplibre-gl', async () => {
  const mock =
    await import('../../shared/forms/controls/coordinates/gps-picker-maplibre.mock');
  return {
    Map: mock.FakeMap,
    Marker: mock.FakeMarker,
    Popup: mock.FakePopup,
  };
});

describe('SectorInfoComponent', () => {
  let fixture: ComponentFixture<SectorInfoComponent>;
  let component: SectorInfoComponent;
  let navigate: Mock;

  function render(request: Observable<Sector>) {
    const paramMap = convertToParamMap({
      'crag-slug': 'crag-1',
      'sector-slug': 'sector-1',
      'area-slug': 'area-1',
    });
    const route = { paramMap: of(paramMap), snapshot: { paramMap } };

    TestBed.configureTestingModule({
      imports: [SectorInfoComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { ...route, parent: { parent: route } },
        },
        {
          provide: SectorsService,
          useValue: {
            getSector: () => request,
            getSectorGrades: () => of({}),
          },
        },
      ],
    });
    // Only the request handling is under test, not the template.
    TestBed.overrideComponent(SectorInfoComponent, {
      set: { template: '', imports: [] },
    });
    navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true);
    fixture = TestBed.createComponent(SectorInfoComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  /**
   * Renders the tab with a failing request and returns what RxJS would
   * report as unhandled, which is what reaches the global error handler.
   */
  function renderWithFailure(status: number): Mock {
    const onUnhandledError = vi.fn();
    vi.useFakeTimers();
    config.onUnhandledError = onUnhandledError;
    try {
      render(
        throwError(
          () => new HttpErrorResponse({ status, url: '/api/sectors/sector-1' }),
        ),
      );
      vi.runAllTimers();
    } finally {
      config.onUnhandledError = null;
      vi.useRealTimers();
    }
    return onUnhandledError;
  }

  it('shows the sector of the route', () => {
    const sector = Object.assign(new Sector(), {
      slug: 'sector-1',
      name: 'Name',
      mapMarkers: [],
    });

    render(of(sector));

    expect(component.sector()).toBe(sector);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('opens the not-found page without an unhandled error when the request answers 404', () => {
    const onUnhandledError = renderWithFailure(404);

    expect(navigate).toHaveBeenCalledWith(['/not-found']);
    expect(onUnhandledError).not.toHaveBeenCalled();
    expect(component.sector()).toBeNull();
    expect(component.loadFailed()).toBe(false);
  });

  it('treats an ended session (401) as a failed load, not as a missing page', () => {
    const onUnhandledError = renderWithFailure(401);

    expect(navigate).not.toHaveBeenCalled();
    expect(onUnhandledError).not.toHaveBeenCalled();
    expect(component.loadFailed()).toBe(true);
  });

  it('still reports other failures of the request', () => {
    const onUnhandledError = renderWithFailure(500);

    expect(navigate).not.toHaveBeenCalled();
    expect(onUnhandledError).toHaveBeenCalledTimes(1);
    expect(onUnhandledError.mock.calls[0][0].status).toBe(500);
  });
});

describe('SectorInfoComponent rendered', () => {
  let fixture: ComponentFixture<SectorInfoComponent>;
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
        SectorInfoComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: (() => {
            const paramMap = convertToParamMap({
              'crag-slug': 'crag-1',
              'sector-slug': 'sector-1',
              'area-slug': 'area-1',
            });
            const route = { paramMap: of(paramMap), snapshot: { paramMap } };
            return { ...route, parent: { parent: route } };
          })(),
        },
        {
          provide: SectorsService,
          useValue: {
            getSector: () => request(),
            getSectorGrades: () => NEVER,
            getSeason: () => NEVER,
          },
        },
      ],
    })
      // The children are not under test.
      .overrideComponent(SectorInfoComponent, {
        set: {
          imports: [
            LoadErrorComponent,
            HlmSkeleton,
            SanitizeHtmlPipe,
            TranslocoDirective,
          ],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(SectorInfoComponent);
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
      content: !!element().querySelector('lc-map'),
    };
  }

  it('offers to try again when the sector cannot be loaded', async () => {
    expect(shown()).toEqual({ skeleton: true, error: false, content: false });

    requests[0].error(new HttpErrorResponse({ status: 500 }));
    // The failure is still passed on to the global error handler.
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    expect(onUnhandledError).toHaveBeenCalledTimes(1);
    expect(shown()).toEqual({ skeleton: false, error: true, content: false });

    element()
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual({ skeleton: true, error: false, content: false });

    requests[1].next(
      Object.assign(new Sector(), {
        slug: 'sector-1',
        name: 'Name',
        mapMarkers: [],
        rules: '<p>Rules</p>',
      }),
    );
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: false, error: false, content: true });
  });
});
