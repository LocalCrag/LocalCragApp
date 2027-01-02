import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationInitStatus, NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { config, Subject, of } from 'rxjs';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { provideMockStore } from '@ngrx/store/testing';
import { RegionService } from '../../../services/crud/region.service';
import { LanguageService } from '../../../services/core/language.service';
import { PageTitleService } from '../../../services/core/page-title.service';
import { RulesAlertService } from '../../../services/core/rules-alert.service';
import { ClosureBannerService } from '../../../services/core/closure-banner.service';
import { selectAuthState } from '../../../ngrx/selectors/auth.selectors';
import {
  selectBgImage,
  selectGymMode,
  selectInstanceName,
  selectInstanceSettingsState,
} from '../../../ngrx/selectors/instance-settings.selectors';
import { RegionComponent } from './region.component';
import type { Mock } from 'vitest';

describe('RegionComponent rendered', () => {
  let fixture: ComponentFixture<RegionComponent>;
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
        RegionComponent,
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
        { provide: RegionService, useValue: { getRegion: () => request() } },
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
      .overrideComponent(RegionComponent, {
        set: {
          imports: [LoadErrorComponent],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(RegionComponent);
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

  it('offers to try again when the region cannot be loaded', async () => {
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

    requests[1].next({ name: 'Region A', image: null, rules: null });
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: false, error: false, content: true });
    expect(pageTitleService.setPortraitTitle).toHaveBeenCalledWith(
      'Region A',
      null,
      null,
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
