import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  ParamMap,
  Router,
  provideRouter,
} from '@angular/router';
import { Title } from '@angular/platform-browser';
import { TranslocoService, TranslocoTestingModule } from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { BehaviorSubject, of, config, Subject } from 'rxjs';
import { CragComponent } from './crag.component';
import { CragsService } from '../../../services/crud/crags.service';
import { RegionService } from '../../../services/crud/region.service';
import { LanguageService } from '../../../services/core/language.service';
import { PageTitleService } from '../../../services/core/page-title.service';
import { RulesAlertService } from '../../../services/core/rules-alert.service';
import { ClosureBannerService } from '../../../services/core/closure-banner.service';
import { selectAuthState } from '../../../ngrx/selectors/auth.selectors';
import {
  selectBgImage,
  selectGymMode,
  selectInstanceSettingsState,
  selectInstanceName,
} from '../../../ngrx/selectors/instance-settings.selectors';
import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationInitStatus, NO_ERRORS_SCHEMA } from '@angular/core';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import type { Mock } from 'vitest';

describe('CragComponent', () => {
  let fixture: ComponentFixture<CragComponent>;
  let store: MockStore;
  let route: {
    paramMap: BehaviorSubject<ParamMap>;
    snapshot: { paramMap: ParamMap };
  };
  let title: { setTitle: ReturnType<typeof vi.fn> };
  let pageTitleService: {
    setPortraitTitle: ReturnType<typeof vi.fn>;
    setBreadcrumbs: ReturnType<typeof vi.fn>;
    setTabs: ReturnType<typeof vi.fn>;
  };

  const spot = (name: string, slug: string) => ({
    name,
    slug,
    portraitImage: null,
    closedReasons: [],
    rules: null,
  });

  const instanceSettings = (instanceName: string) =>
    ({ instanceName, skippedHierarchyLayers: 0 }) as never;

  beforeEach(() => {
    title = { setTitle: vi.fn() };
    pageTitleService = {
      setPortraitTitle: vi.fn(),
      setBreadcrumbs: vi.fn(),
      setTabs: vi.fn(),
    };
    const params = convertToParamMap({ 'crag-slug': 'crag-a' });
    route = {
      paramMap: new BehaviorSubject(params),
      snapshot: { paramMap: params },
    };

    TestBed.configureTestingModule({
      providers: [
        provideMockStore(),
        {
          provide: ActivatedRoute,
          useValue: route,
        },
        { provide: Router, useValue: { navigate: vi.fn() } },
        { provide: Title, useValue: title },
        {
          provide: TranslocoService,
          useValue: { translate: (k: string) => k },
        },
        {
          provide: CragsService,
          useValue: { getCrag: () => of(spot('Crag A', 'crag-a')) },
        },
        { provide: RegionService, useValue: { getRegionCached: () => of({}) } },
        {
          provide: LanguageService,
          useValue: { renderedLanguage$: of(false) },
        },
        { provide: PageTitleService, useValue: pageTitleService },
        { provide: RulesAlertService, useValue: { setContext: vi.fn() } },
        { provide: ClosureBannerService, useValue: { setReasons: vi.fn() } },
      ],
    });
    TestBed.overrideComponent(CragComponent, { set: { imports: [] } });
    TestBed.overrideTemplate(CragComponent, '');

    store = TestBed.inject(MockStore);
    store.overrideSelector(selectAuthState, {
      authResolved: true,
      user: null,
    } as never);
    store.overrideSelector(selectGymMode, false);
    store.overrideSelector(selectBgImage, null);
    store.overrideSelector(
      selectInstanceSettingsState,
      instanceSettings('Instance'),
    );

    fixture = TestBed.createComponent(CragComponent);
    fixture.detectChanges();
  });

  it('should update title and breadcrumbs when the instance settings change', () => {
    expect(title.setTitle).toHaveBeenCalledTimes(1);
    expect(pageTitleService.setBreadcrumbs).toHaveBeenCalledTimes(1);

    store.overrideSelector(
      selectInstanceSettingsState,
      instanceSettings('Renamed'),
    );
    store.refreshState();

    expect(title.setTitle).toHaveBeenCalledTimes(2);
    expect(title.setTitle.mock.lastCall[0]).toContain('Renamed');
    expect(pageTitleService.setBreadcrumbs).toHaveBeenCalledTimes(2);
  });

  it('should stop updating title and breadcrumbs after the page is destroyed', () => {
    fixture.destroy();
    title.setTitle.mockClear();
    pageTitleService.setBreadcrumbs.mockClear();

    store.overrideSelector(
      selectInstanceSettingsState,
      instanceSettings('Renamed'),
    );
    store.refreshState();

    expect(title.setTitle).not.toHaveBeenCalled();
    expect(pageTitleService.setBreadcrumbs).not.toHaveBeenCalled();
  });

  it('should update the title once after the route changed to another crag', () => {
    const other = convertToParamMap({ 'crag-slug': 'crag-b' });
    route.snapshot.paramMap = other;
    route.paramMap.next(other);
    title.setTitle.mockClear();
    pageTitleService.setBreadcrumbs.mockClear();

    store.overrideSelector(
      selectInstanceSettingsState,
      instanceSettings('Renamed'),
    );
    store.refreshState();

    // The updates of the crag shown before must not run as well.
    expect(title.setTitle).toHaveBeenCalledTimes(1);
    expect(pageTitleService.setBreadcrumbs).toHaveBeenCalledTimes(1);
  });
});

describe('CragComponent rendered', () => {
  let fixture: ComponentFixture<CragComponent>;
  let requests: Subject<unknown>[];
  let onUnhandledError: Mock;

  /** A request that the test answers later. */
  function request(): Subject<unknown> {
    const subject = new Subject<unknown>();
    requests.push(subject);
    return subject;
  }

  const pageTitleService = {
    setPortraitTitle: vi.fn(),
    setBreadcrumbs: vi.fn(),
    setTabs: vi.fn(),
  };

  beforeEach(async () => {
    requests = [];
    onUnhandledError = vi.fn();
    config.onUnhandledError = onUnhandledError;
    await TestBed.configureTestingModule({
      imports: [
        CragComponent,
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
        { provide: CragsService, useValue: { getCrag: () => request() } },
        { provide: RegionService, useValue: { getRegionCached: () => of({}) } },
        {
          provide: LanguageService,
          useValue: { renderedLanguage$: of(false) },
        },
        { provide: PageTitleService, useValue: pageTitleService },
        { provide: RulesAlertService, useValue: { setContext: vi.fn() } },
        { provide: ClosureBannerService, useValue: { setReasons: vi.fn() } },
        provideMockStore({
          selectors: [
            {
              selector: selectAuthState,
              value: { authResolved: true, user: null } as never,
            },
            { selector: selectGymMode, value: false },
            { selector: selectBgImage, value: null },
            { selector: selectInstanceName, value: 'Instance' },
            {
              selector: selectInstanceSettingsState,
              value: {
                instanceName: 'Instance',
                skippedHierarchyLayers: 0,
              } as never,
            },
          ],
        }),
      ],
    })
      // The children are not under test.
      .overrideComponent(CragComponent, {
        set: {
          imports: [LoadErrorComponent],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(CragComponent);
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
      content: !!element().querySelector('router-outlet'),
    };
  }

  it('offers to try again when the crag cannot be loaded', async () => {
    expect(shown()).toEqual({ skeleton: false, error: false, content: true });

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
    expect(shown()).toEqual({ skeleton: false, error: false, content: true });

    requests[1].next({
      name: 'Crag A',
      slug: 'crag-1',
      portraitImage: null,
      closedReasons: [],
      rules: null,
    });
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: false, error: false, content: true });
    expect(pageTitleService.setPortraitTitle).toHaveBeenCalledWith(
      'Crag A',
      null,
      null,
      expect.anything(),
    );
  });

  it('shows the load error, not the not-found page, when the session has ended (401)', async () => {
    const navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true);

    requests[0].error(new HttpErrorResponse({ status: 401 }));
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    expect(navigate).not.toHaveBeenCalled();
    expect(onUnhandledError).not.toHaveBeenCalled();
    expect(shown()).toEqual({ skeleton: false, error: true, content: false });
  });
});
