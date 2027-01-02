import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationInitStatus, NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { HlmSkeleton } from '@spartan-ng/helm/skeleton';
import { config, Observable, of, Subject, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { Crag } from '../../../models/crag';
import { CragsService } from '../../../services/crud/crags.service';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { SanitizeHtmlPipe } from '../../shared/pipes/sanitize-html.pipe';
import { CragRulesComponent } from './crag-rules.component';

describe('CragRulesComponent', () => {
  let fixture: ComponentFixture<CragRulesComponent>;
  let component: CragRulesComponent;
  let navigate: Mock;

  function render(request: Observable<Crag>) {
    const paramMap = convertToParamMap({
      'crag-slug': 'crag-1',
      'sector-slug': 'sector-1',
      'area-slug': 'area-1',
    });
    const route = { paramMap: of(paramMap), snapshot: { paramMap } };

    TestBed.configureTestingModule({
      imports: [CragRulesComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { ...route, parent: { parent: route } },
        },
        {
          provide: CragsService,
          useValue: {
            getCrag: () => request,
          },
        },
      ],
    });
    // Only the request handling is under test, not the template.
    TestBed.overrideComponent(CragRulesComponent, {
      set: { template: '', imports: [] },
    });
    navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true);
    fixture = TestBed.createComponent(CragRulesComponent);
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
          () => new HttpErrorResponse({ status, url: '/api/crags/crag-1' }),
        ),
      );
      vi.runAllTimers();
    } finally {
      config.onUnhandledError = null;
      vi.useRealTimers();
    }
    return onUnhandledError;
  }

  it('shows the crag of the route', () => {
    const crag = Object.assign(new Crag(), {
      slug: 'crag-1',
      name: 'Name',
      mapMarkers: [],
      rules: '<p>Rules</p>',
    });

    render(of(crag));

    expect(component.crag()).toBe(crag);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('opens the not-found page without an unhandled error when the request answers 404', () => {
    const onUnhandledError = renderWithFailure(404);

    expect(navigate).toHaveBeenCalledWith(['/not-found']);
    expect(onUnhandledError).not.toHaveBeenCalled();
    expect(component.crag()).toBeNull();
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

describe('CragRulesComponent rendered', () => {
  let fixture: ComponentFixture<CragRulesComponent>;
  let requests: Subject<Crag>[];
  let onUnhandledError: Mock;

  beforeEach(async () => {
    requests = [];
    onUnhandledError = vi.fn();
    config.onUnhandledError = onUnhandledError;
    const paramMap = convertToParamMap({ 'crag-slug': 'crag-1' });
    const route = { paramMap: of(paramMap), snapshot: { paramMap } };
    await TestBed.configureTestingModule({
      imports: [
        CragRulesComponent,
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
          useValue: { ...route, parent: { parent: route } },
        },
        {
          provide: CragsService,
          useValue: {
            getCrag: () => {
              const request = new Subject<Crag>();
              requests.push(request);
              return request;
            },
          },
        },
      ],
    })
      // The children of the tab are not under test.
      .overrideComponent(CragRulesComponent, {
        set: {
          imports: [LoadErrorComponent, HlmSkeleton, SanitizeHtmlPipe],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(CragRulesComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    config.onUnhandledError = null;
  });

  function shown(): { skeleton: boolean; error: boolean; content: boolean } {
    const element = fixture.nativeElement as HTMLElement;
    return {
      skeleton: !!element.querySelector('[hlmSkeleton]'),
      error: !!element.querySelector('[data-cy="load-error"]'),
      content: !!element.querySelector('.wysiwyg-content'),
    };
  }

  it('offers to try again when the crag cannot be loaded', async () => {
    expect(shown()).toEqual({ skeleton: true, error: false, content: false });

    requests[0].error(new HttpErrorResponse({ status: 500 }));
    // The failure is still passed on to the global error handler.
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    expect(onUnhandledError).toHaveBeenCalledTimes(1);
    expect(shown()).toEqual({ skeleton: false, error: true, content: false });

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual({ skeleton: true, error: false, content: false });

    requests[1].next(
      Object.assign(new Crag(), { slug: 'crag-1', rules: '<p>Rules</p>' }),
    );
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: false, error: false, content: true });
  });
});
