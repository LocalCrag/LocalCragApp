import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import {
  TranslocoService,
  TranslocoTestingModule,
  TranslocoDirective,
} from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { config, Observable, of, throwError, Subject } from 'rxjs';
import type { Mock } from 'vitest';
import { Sector } from '../../../models/sector';
import { SectorsService } from '../../../services/crud/sectors.service';
import { SectorListComponent } from './sector-list.component';
import { ApplicationInitStatus, NO_ERRORS_SCHEMA } from '@angular/core';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { SanitizeHtmlPipe } from '../../shared/pipes/sanitize-html.pipe';

describe('SectorListComponent', () => {
  let fixture: ComponentFixture<SectorListComponent>;
  let component: SectorListComponent;
  let navigate: Mock;

  function render(request: Observable<Sector[]>) {
    const paramMap = convertToParamMap({
      'crag-slug': 'crag-1',
      'sector-slug': 'sector-1',
      'area-slug': 'area-1',
    });
    const route = { paramMap: of(paramMap), snapshot: { paramMap } };

    TestBed.configureTestingModule({
      imports: [SectorListComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { ...route, parent: { parent: route } },
        },
        {
          provide: SectorsService,
          useValue: {
            getSectors: () => request,
          },
        },
        provideMockStore(),
        {
          provide: TranslocoService,
          useValue: { translate: (key: string) => key },
        },
        { provide: HlmDialogService, useValue: {} },
      ],
    });
    // Only the request handling is under test, not the template.
    TestBed.overrideComponent(SectorListComponent, {
      set: { template: '', imports: [] },
    });
    navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true);
    fixture = TestBed.createComponent(SectorListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  /**
   * Renders the list with a failing request and returns what RxJS would
   * report as unhandled, which is what reaches the global error handler.
   */
  function renderWithFailure(status: number): Mock {
    const onUnhandledError = vi.fn();
    vi.useFakeTimers();
    config.onUnhandledError = onUnhandledError;
    try {
      render(
        throwError(
          () =>
            new HttpErrorResponse({ status, url: '/api/crags/crag-1/sectors' }),
        ),
      );
      vi.runAllTimers();
    } finally {
      config.onUnhandledError = null;
      vi.useRealTimers();
    }
    return onUnhandledError;
  }

  it('lists the sectors of the crag', () => {
    const sectors = [
      Object.assign(new Sector(), { slug: 'sector-1', name: 'Name' }),
    ];

    render(of(sectors));

    expect(component.sectors()).toEqual(sectors);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('opens the not-found page without an unhandled error when the request answers 404', () => {
    const onUnhandledError = renderWithFailure(404);

    expect(navigate).toHaveBeenCalledWith(['/not-found']);
    expect(onUnhandledError).not.toHaveBeenCalled();
    expect(component.sectors()).toBeNull();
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

describe('SectorListComponent rendered', () => {
  let fixture: ComponentFixture<SectorListComponent>;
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
        SectorListComponent,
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
          useValue: { getSectors: () => request() },
        },
        provideMockStore(),
        { provide: HlmDialogService, useValue: {} },
      ],
    })
      // The children are not under test.
      .overrideComponent(SectorListComponent, {
        set: {
          imports: [LoadErrorComponent, SanitizeHtmlPipe, TranslocoDirective],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(SectorListComponent);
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
      skeleton: !!element().querySelector('lc-topo-dataview-skeleton'),
      error: !!element().querySelector('[data-cy="load-error"]'),
      content: !!element().querySelector('.clickable-data-item'),
      empty: Array.from(element().querySelectorAll('[hlmAlert]')).some(
        (alert) => !alert.closest('[data-cy="load-error"]'),
      ),
    };
  }

  it('offers to try again when the sectors cannot be loaded', async () => {
    expect(shown()).toEqual({
      skeleton: true,
      error: false,
      content: false,
      empty: false,
    });

    requests[0].error(new HttpErrorResponse({ status: 500 }));
    // The failure is still passed on to the global error handler.
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    expect(onUnhandledError).toHaveBeenCalledTimes(1);
    expect(shown()).toEqual({
      skeleton: false,
      error: true,
      content: false,
      empty: false,
    });

    element()
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual({
      skeleton: true,
      error: false,
      content: false,
      empty: false,
    });

    requests[1].next([
      Object.assign(new Sector(), { slug: 'sector-1', name: 'Name' }),
    ]);
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({
      skeleton: false,
      error: false,
      content: true,
      empty: false,
    });
  });
});
