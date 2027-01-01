import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  ParamMap,
  Router,
} from '@angular/router';
import { Title } from '@angular/platform-browser';
import { TranslocoService } from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { BehaviorSubject, of } from 'rxjs';
import { AreaComponent } from './area.component';
import { CragsService } from '../../../services/crud/crags.service';
import { SectorsService } from '../../../services/crud/sectors.service';
import { AreasService } from '../../../services/crud/areas.service';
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
} from '../../../ngrx/selectors/instance-settings.selectors';

describe('AreaComponent', () => {
  let fixture: ComponentFixture<AreaComponent>;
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
    const params = convertToParamMap({
      'crag-slug': 'crag-a',
      'sector-slug': 'sector-a',
      'area-slug': 'area-a',
    });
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
        {
          provide: SectorsService,
          useValue: { getSector: () => of(spot('Sector A', 'sector-a')) },
        },
        {
          provide: AreasService,
          useValue: { getArea: () => of(spot('Area A', 'area-a')) },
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
    TestBed.overrideComponent(AreaComponent, { set: { imports: [] } });
    TestBed.overrideTemplate(AreaComponent, '');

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

    fixture = TestBed.createComponent(AreaComponent);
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

  it('should update the title once after the route changed to another area', () => {
    const other = convertToParamMap({
      'crag-slug': 'crag-a',
      'sector-slug': 'sector-a',
      'area-slug': 'area-b',
    });
    route.snapshot.paramMap = other;
    route.paramMap.next(other);
    title.setTitle.mockClear();
    pageTitleService.setBreadcrumbs.mockClear();

    store.overrideSelector(
      selectInstanceSettingsState,
      instanceSettings('Renamed'),
    );
    store.refreshState();

    // The updates of the area shown before must not run as well.
    expect(title.setTitle).toHaveBeenCalledTimes(1);
    expect(pageTitleService.setBreadcrumbs).toHaveBeenCalledTimes(1);
  });
});
