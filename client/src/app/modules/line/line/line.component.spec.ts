import { HttpErrorResponse } from '@angular/common/http';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { config, Observable, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { LineType } from '../../../enums/line-type';
import { Area } from '../../../models/area';
import { Crag } from '../../../models/crag';
import { Line } from '../../../models/line';
import { Sector } from '../../../models/sector';
import { initialInstanceSettingsState } from '../../../ngrx/reducers/instance-settings.reducers';
import { ClosureBannerService } from '../../../services/core/closure-banner.service';
import { LanguageService } from '../../../services/core/language.service';
import { PageTitleService } from '../../../services/core/page-title.service';
import { RulesAlertService } from '../../../services/core/rules-alert.service';
import { AreasService } from '../../../services/crud/areas.service';
import { CragsService } from '../../../services/crud/crags.service';
import { LinesService } from '../../../services/crud/lines.service';
import { RegionService } from '../../../services/crud/region.service';
import { ScalesService } from '../../../services/crud/scales.service';
import { SectorsService } from '../../../services/crud/sectors.service';
import { LineComponent } from './line.component';

@Component({ selector: 'lc-line-tab-stub', template: 'tab content' })
class TabStubComponent {}

function loadedLine(): Line {
  return Object.assign(new Line(), {
    id: 'line-1',
    slug: 'line',
    name: 'Line',
    type: LineType.BOULDER,
    gradeScale: 'FB',
    authorGradeValue: 10,
    userGradeValue: 10,
    videos: [],
    ascentVideos: [],
    topoImages: [],
  });
}

describe('LineComponent', () => {
  let fixture: ComponentFixture<LineComponent>;
  let component: LineComponent;
  let getLine: Mock;
  let getSector: Mock;
  let setTabs: Mock;
  let navigate: Mock;
  let onUnhandledError: Mock;

  beforeEach(() => {
    // What RxJS reports here is what reaches the global error handler.
    onUnhandledError = vi.fn();
    config.onUnhandledError = onUnhandledError;
  });

  afterEach(() => {
    config.onUnhandledError = null;
  });

  async function render(line$: Observable<Line>) {
    const paramMap = convertToParamMap({
      'crag-slug': 'crag',
      'sector-slug': 'sector',
      'area-slug': 'area',
      'line-slug': 'line',
    });
    getLine = vi.fn(() => line$);
    getSector = vi.fn(() =>
      of(Object.assign(new Sector(), { slug: 'sector', name: 'Sector' })),
    );
    setTabs = vi.fn();
    await TestBed.configureTestingModule({
      imports: [
        LineComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideRouter([
          { path: '', component: TabStubComponent, outlet: 'lineContent' },
        ]),
        provideMockStore({
          initialState: {
            auth: { authResolved: true, user: null },
            instanceSettings: initialInstanceSettingsState,
          },
        }),
        {
          provide: ActivatedRoute,
          useValue: { paramMap: of(paramMap), snapshot: { paramMap } },
        },
        {
          provide: CragsService,
          useValue: {
            getCrag: () =>
              of(Object.assign(new Crag(), { slug: 'crag', name: 'Crag' })),
          },
        },
        { provide: SectorsService, useValue: { getSector } },
        {
          provide: AreasService,
          useValue: {
            getArea: () =>
              of(Object.assign(new Area(), { slug: 'area', name: 'Area' })),
          },
        },
        { provide: LinesService, useValue: { getLine } },
        { provide: RegionService, useValue: { getRegionCached: () => of({}) } },
        {
          provide: ScalesService,
          useValue: { gradeNameByValue: () => of('6A') },
        },
        {
          provide: PageTitleService,
          useValue: {
            setPortraitTitle: vi.fn(),
            setBreadcrumbs: vi.fn(),
            setTabs,
          },
        },
        { provide: RulesAlertService, useValue: { setContext: vi.fn() } },
        { provide: ClosureBannerService, useValue: { setReasons: vi.fn() } },
        { provide: LanguageService, useValue: { renderedLanguage$: of(true) } },
      ],
    }).compileComponents();
    navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true) as Mock;
    fixture = TestBed.createComponent(LineComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function failure(status: number) {
    return throwError(
      () => new HttpErrorResponse({ status, url: '/api/lines/line' }),
    );
  }

  function element(): HTMLElement {
    return fixture.nativeElement;
  }

  function shown() {
    return {
      error: !!element().querySelector('[data-cy="load-error"]'),
      tabOutlet: !!element().querySelector('router-outlet'),
    };
  }

  async function reported(): Promise<unknown[]> {
    await new Promise((resolve) => setTimeout(resolve));
    return onUnhandledError.mock.calls.map(([error]) => error.status);
  }

  async function tryAgain() {
    element()
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();
  }

  it('loads the line of the route and builds its tabs', async () => {
    await render(of(loadedLine()));

    expect(component.line()?.id).toBe('line-1');
    expect(setTabs).toHaveBeenCalled();
    expect(shown()).toEqual({ error: false, tabOutlet: true });
    expect(await reported()).toEqual([]);
  });

  it('opens the not-found page for a line that does not exist', async () => {
    await render(failure(404));

    expect(navigate).toHaveBeenCalledWith(['/not-found']);
    expect(shown()).toEqual({ error: false, tabOutlet: true });
    expect(await reported()).toEqual([]);
  });

  it('offers to try again when the line cannot be loaded, and still reports the error', async () => {
    await render(failure(500));

    expect(shown()).toEqual({ error: true, tabOutlet: false });
    expect(navigate).not.toHaveBeenCalled();
    expect(setTabs).not.toHaveBeenCalled();
    expect(await reported()).toEqual([500]);

    await tryAgain();

    expect(shown()).toEqual({ error: true, tabOutlet: false });
    expect(await reported()).toEqual([500, 500]);

    getLine.mockReturnValue(of(loadedLine()));
    await tryAgain();

    expect(getLine).toHaveBeenCalledTimes(3);
    expect(shown()).toEqual({ error: false, tabOutlet: true });
    expect(component.line()?.id).toBe('line-1');
    expect(setTabs).toHaveBeenCalled();
  });

  it('offers to try again when a parent of the line cannot be loaded', async () => {
    await render(of(loadedLine()));
    getSector.mockReturnValue(failure(500));

    component.retryLoad();
    await fixture.whenStable();

    expect(shown()).toEqual({ error: true, tabOutlet: false });
    expect(await reported()).toEqual([500]);
  });

  it('treats an ended session like any failed load: no not-found page, nothing reported', async () => {
    await render(failure(401));

    expect(shown()).toEqual({ error: true, tabOutlet: false });
    expect(navigate).not.toHaveBeenCalled();
    expect(await reported()).toEqual([]);
  });
});
