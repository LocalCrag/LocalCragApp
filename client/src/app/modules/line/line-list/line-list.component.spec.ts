import { ApplicationInitStatus } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockActions } from '@ngrx/effects/testing';
import { Action } from '@ngrx/store';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import {
  asapScheduler,
  BehaviorSubject,
  Observable,
  observeOn,
  of,
  Subject,
  throwError,
} from 'rxjs';
import type { Mock } from 'vitest';
import { LineType } from '../../../enums/line-type';
import { Line } from '../../../models/line';
import { reloadAfterAscent } from '../../../ngrx/actions/ascent.actions';
import { todoAdded } from '../../../ngrx/actions/todo.actions';
import { initialDeviceState } from '../../../ngrx/reducers/device.reducers';
import { initialInstanceSettingsState } from '../../../ngrx/reducers/instance-settings.reducers';
import { LanguageService } from '../../../services/core/language.service';
import { AreasService } from '../../../services/crud/areas.service';
import { CragsService } from '../../../services/crud/crags.service';
import { IsTodoService } from '../../../services/crud/is-todo.service';
import { LinesService } from '../../../services/crud/lines.service';
import { RegionService } from '../../../services/crud/region.service';
import { ScalesService } from '../../../services/crud/scales.service';
import { SectorsService } from '../../../services/crud/sectors.service';
import { TicksService } from '../../../services/crud/ticks.service';
import {
  defaultLineListAdvancedFilters,
  LineListFiltersPersisted,
} from '../line-list-filters/line-list-filter.logic';
import { LineListComponent } from './line-list.component';

const STORAGE_KEY = 'lineListFiltersV1';

type Scope = { crag?: string; sector?: string; area?: string };

function line(id: string): Line {
  return Object.assign(new Line(), {
    id,
    slug: id,
    name: id,
    type: LineType.BOULDER,
    gradeScale: 'FB',
    authorGradeValue: 10,
    userGradeValue: 10,
    videos: [],
    topoImages: [],
  });
}

describe('LineListComponent', () => {
  let fixture: ComponentFixture<LineListComponent>;
  let component: LineListComponent;
  let linesService: { getLines: Mock };
  let ticksService: { getTicks: Mock };
  let isTodoService: { getIsTodo: Mock };
  let scalesService: { getScale: Mock; gradeNameByValue: Mock };
  let grades: Record<string, Mock>;
  let actions$: Subject<Action>;
  let dialogOpen: Mock;
  let navigate: Mock;
  /** The store's auth user. Tests for visitors set it to null before render. */
  let user: object | null;

  beforeEach(() => {
    user = { id: 'user' };
    localStorage.removeItem(STORAGE_KEY);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.removeItem(STORAGE_KEY);
  });

  async function render(
    options: {
      scope?: Scope;
      distribution?: Record<string, Record<string, number>>;
      pages?: { items: Line[]; hasNext: boolean }[];
      ticks?: string[];
      todos?: string[];
      gymMode?: boolean;
      renderedLanguage$?: Observable<string>;
      distributionFails?: boolean;
      scaleFails?: boolean;
      /** Renders the real template. Most tests only need the class. */
      realTemplate?: boolean;
    } = {},
  ) {
    const scope = options.scope ?? {
      crag: 'crag',
      sector: 'sector',
      area: 'area',
    };
    const distribution = options.distribution ?? { BOULDER: { FB: 5 } };
    const pages = [...(options.pages ?? [{ items: [], hasNext: false }])];
    linesService = {
      getLines: vi.fn(() => of(pages.shift() ?? { items: [], hasNext: false })),
    };
    ticksService = {
      getTicks: vi.fn(() => of(new Set(options.ticks ?? []))),
    };
    isTodoService = {
      getIsTodo: vi.fn(() => of(new Set(options.todos ?? []))),
    };
    scalesService = {
      gradeNameByValue: vi.fn(() => of('6A')),
      getScale: vi.fn(() =>
        options.scaleFails
          ? throwError(() => new Error('500'))
          : of({
              grades: [
                { name: 'P', value: -1 },
                { name: '6A', value: 10 },
                { name: '8A', value: 22 },
              ],
            }),
      ),
    };
    // Like HTTP, the distribution arrives after ngOnInit has finished.
    const later = () =>
      (options.distributionFails
        ? throwError(() => new Error('500'))
        : of(distribution)
      ).pipe(observeOn(asapScheduler));
    grades = {
      getAreaGrades: vi.fn(later),
      getSectorGrades: vi.fn(later),
      getCragGrades: vi.fn(later),
      getRegionGrades: vi.fn(later),
    };
    actions$ = new Subject<Action>();
    dialogOpen = vi.fn();
    const paramMap = convertToParamMap({
      ...(scope.crag ? { 'crag-slug': scope.crag } : {}),
      ...(scope.sector ? { 'sector-slug': scope.sector } : {}),
      ...(scope.area ? { 'area-slug': scope.area } : {}),
    });
    const testBed = TestBed.configureTestingModule({
      imports: [
        LineListComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideRouter([]),
        provideMockStore({
          initialState: {
            auth: { authResolved: true, user },
            device: initialDeviceState,
            instanceSettings: {
              ...initialInstanceSettingsState,
              gymMode: options.gymMode ?? false,
            },
          },
        }),
        provideMockActions(() => actions$ as Observable<Action>),
        {
          provide: ActivatedRoute,
          useValue: { parent: { parent: { snapshot: { paramMap } } } },
        },
        { provide: LinesService, useValue: linesService },
        { provide: TicksService, useValue: ticksService },
        { provide: IsTodoService, useValue: isTodoService },
        { provide: ScalesService, useValue: scalesService },
        {
          provide: AreasService,
          useValue: { getAreaGrades: grades['getAreaGrades'] },
        },
        {
          provide: SectorsService,
          useValue: { getSectorGrades: grades['getSectorGrades'] },
        },
        {
          provide: CragsService,
          useValue: { getCragGrades: grades['getCragGrades'] },
        },
        {
          provide: RegionService,
          useValue: { getRegionGrades: grades['getRegionGrades'] },
        },
        {
          provide: LanguageService,
          useValue: {
            renderedLanguage$: options.renderedLanguage$ ?? of(true),
            calculatedLanguage: 'en',
          },
        },
        { provide: HlmDialogService, useValue: { open: dialogOpen } },
      ],
    });
    if (!options.realTemplate) {
      // The list rows pull in topo viewers, grade pipes and many buttons; the
      // decisions under test live in the component class.
      testBed.overrideTemplate(LineListComponent, '');
    }
    await testBed.compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true) as Mock;
    fixture = TestBed.createComponent(LineListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }

  function lastParams(): Record<string, unknown> {
    return linesService.getLines.mock.lastCall![0];
  }

  function persist(payload: LineListFiltersPersisted): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  }

  describe('grade distribution source', () => {
    it.each([
      [{ crag: 'c', sector: 's', area: 'a' }, 'getAreaGrades', 'a'],
      [{ crag: 'c', sector: 's' }, 'getSectorGrades', 's'],
      [{ crag: 'c' }, 'getCragGrades', 'c'],
      [{}, 'getRegionGrades', undefined],
    ] as [Scope, string, string | undefined][])(
      'scope %j uses %s',
      async (scope, method, slug) => {
        await render({ scope });
        expect(grades[method]).toHaveBeenCalledTimes(1);
        if (slug) {
          expect(grades[method]).toHaveBeenCalledWith(slug);
        }
        for (const other of Object.keys(grades).filter((m) => m !== method)) {
          expect(grades[other]).not.toHaveBeenCalled();
        }
      },
    );
  });

  it('loads the first page sorted by grade, scoped and with the full grade range', async () => {
    await render();
    expect(lastParams()).toEqual({
      page: 1,
      order_by: 'grade_value',
      order_direction: 'desc',
      per_page: 10,
      crag_slug: 'crag',
      sector_slug: 'sector',
      area_slug: 'area',
      line_type: LineType.BOULDER,
      grade_scale: 'FB',
      min_grade: -2,
      max_grade: 22,
    });
    expect(component.maxGradeValue()).toBe(22);
  });

  it('only scopes by the slugs that are present', async () => {
    await render({ scope: { crag: 'crag' } });
    expect(lastParams()['crag_slug']).toBe('crag');
    expect(lastParams()).not.toHaveProperty('sector_slug');
    expect(lastParams()).not.toHaveProperty('area_slug');
  });

  it('offers ALL plus every scale with lines, and does not filter grades for ALL', async () => {
    await render({
      distribution: { BOULDER: { FB: 3, Hueco: 0 }, SPORT: { French: 2 } },
    });
    expect(
      component.availableScales().map((s) => s.value?.gradeScale ?? 'ALL'),
    ).toEqual(['ALL', 'FB', 'French']);
    expect(component.scaleKey.value).toBeUndefined();
    expect(lastParams()).not.toHaveProperty('grade_scale');
    expect(lastParams()).not.toHaveProperty('min_grade');
  });

  it('loads without grade filters when there is nothing to filter', async () => {
    await render({ distribution: {} });
    expect(linesService.getLines).toHaveBeenCalledTimes(1);
    expect(scalesService.getScale).not.toHaveBeenCalled();
  });

  it('restores a saved scale and clamps the saved range to the scale', async () => {
    persist({
      advanced: defaultLineListAdvancedFilters(),
      grade: {
        scale: { lineType: LineType.SPORT, gradeScale: 'French' },
        range: [-5, 99],
      },
    });
    await render({
      distribution: { BOULDER: { FB: 3 }, SPORT: { French: 2 } },
    });
    expect(component.scaleKey.value).toEqual({
      lineType: LineType.SPORT,
      gradeScale: 'French',
    });
    expect(component.gradeFilterRange).toEqual([-2, 22]);
    expect(lastParams()).toMatchObject({
      line_type: LineType.SPORT,
      grade_scale: 'French',
      min_grade: -2,
      max_grade: 22,
    });
  });

  it('ignores the range of a saved scale that this list does not have', async () => {
    persist({
      advanced: defaultLineListAdvancedFilters(),
      grade: {
        scale: { lineType: LineType.TRAD, gradeScale: 'YDS' },
        range: [10, 10],
      },
    });
    await render();
    expect(component.scaleKey.value?.gradeScale).toBe('FB');
    expect(component.gradeFilterRange).toEqual([-2, 22]);
  });

  it('applies saved advanced filters to the query', async () => {
    persist({
      advanced: { ...defaultLineListAdvancedFilters(), climbState: 'climbed' },
      grade: { scale: null, range: [-2, -2] },
    });
    await render();
    expect(lastParams()['climb_filter']).toBe('climbed');
    expect(component.filtersMayHideLines()).toBe(true);
  });

  it('appends pages and merges ticks and todos', async () => {
    await render({
      pages: [
        { items: [line('a'), line('b')], hasNext: true },
        { items: [line('c')], hasNext: false },
      ],
      ticks: ['a'],
      todos: ['b'],
    });
    expect(ticksService.getTicks).toHaveBeenCalledWith(null, null, null, [
      'a',
      'b',
    ]);
    expect(component.lines()!.map((l) => l.id)).toEqual(['a', 'b']);
    expect(component.hasNextPage).toBe(true);
    component.loadNextPage();
    expect(lastParams()['page']).toBe(2);
    expect(component.lines()!.map((l) => l.id)).toEqual(['a', 'b', 'c']);
    expect(component.hasNextPage).toBe(false);
    expect(component.ticks().has('a')).toBe(true);
    expect(component.isTodo().has('b')).toBe(true);
  });

  it('skips tick and todo lookups for an empty page', async () => {
    await render();
    expect(ticksService.getTicks).not.toHaveBeenCalled();
    expect(isTodoService.getIsTodo).not.toHaveBeenCalled();
    expect(component.lines()).toEqual([]);
  });

  it('toggling the archive reloads archived lines', async () => {
    await render();
    component.toggleArchive();
    expect(lastParams()['archived']).toBe('1');
    expect(lastParams()['page']).toBe(1);
    component.toggleArchive();
    expect(lastParams()).not.toHaveProperty('archived');
  });

  it('reloads only when the slider range actually changed and remembers it', async () => {
    await render();
    const calls = linesService.getLines.mock.calls.length;
    component.reloadOnSlideEnd();
    expect(linesService.getLines.mock.calls.length).toBe(calls);

    component.gradeFilterRange = [10, 22];
    component.reloadOnSlideEnd();
    expect(lastParams()).toMatchObject({ min_grade: 10, max_grade: 22 });
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
    expect(saved.grade).toEqual({
      scale: { lineType: LineType.BOULDER, gradeScale: 'FB' },
      range: [10, 22],
    });
  });

  it('moving the slider while ALL is selected switches to the slider scale', async () => {
    await render({
      distribution: { BOULDER: { FB: 3 }, SPORT: { French: 2 } },
    });
    component.gradeFilterRange = [10, 22];
    component.reloadOnSlideEnd();
    expect(component.scaleKey.value?.gradeScale).toBe('FB');
    expect(lastParams()).toMatchObject({ grade_scale: 'FB', min_grade: 10 });
  });

  describe('store actions', () => {
    it('marks a ticked line and reloads only when filtering by climb state', async () => {
      await render();
      const calls = linesService.getLines.mock.calls.length;
      actions$.next(reloadAfterAscent({ ascendedLineId: 'x' }));
      expect(component.ticks().has('x')).toBe(true);
      expect(linesService.getLines.mock.calls.length).toBe(calls);
    });

    it('reloads after an ascent when the list hides climbed lines', async () => {
      persist({
        advanced: {
          ...defaultLineListAdvancedFilters(),
          climbState: 'notClimbed',
        },
        grade: { scale: null, range: [-2, -2] },
      });
      await render();
      const calls = linesService.getLines.mock.calls.length;
      actions$.next(reloadAfterAscent({ ascendedLineId: 'x' }));
      expect(linesService.getLines.mock.calls.length).toBe(calls + 1);
    });

    it('marks lines added to the todo list', async () => {
      await render();
      actions$.next(todoAdded({ todoLineId: 't' }));
      expect(component.isTodo().has('t')).toBe(true);
    });
  });

  describe('openVideo', () => {
    function click(): MouseEvent {
      return new MouseEvent('click');
    }

    it('opens the video page of a line with videos', async () => {
      await render();
      const l = Object.assign(line('v'), {
        videos: [{ url: 'x' }],
        cragSlug: 'c',
        sectorSlug: 's',
        areaSlug: 'a',
      });
      component.openVideo(click(), l);
      expect(navigate).toHaveBeenCalledWith([
        '/topo',
        'c',
        's',
        'a',
        'v',
        'videos',
      ]);
    });

    it('does nothing for lines without videos or hierarchy slugs', async () => {
      await render();
      component.openVideo(click(), line('v'));
      component.openVideo(
        click(),
        Object.assign(line('w'), { videos: [{ url: 'x' }] }),
      );
      expect(navigate).not.toHaveBeenCalled();
    });
  });

  describe('climb filter and login state', () => {
    const climbed = (): LineListFiltersPersisted => ({
      advanced: { ...defaultLineListAdvancedFilters(), climbState: 'climbed' },
      grade: { scale: null, range: [-2, -2] },
    });

    function setUser(next: object | null) {
      user = next;
      TestBed.inject(MockStore).setState({
        auth: { authResolved: true, user },
        device: initialDeviceState,
        instanceSettings: initialInstanceSettingsState,
      });
    }

    it('offers the climb filter to a logged-in user', async () => {
      await render();
      dialogOpen.mockReturnValue({ closed$: new Subject<unknown>() });
      component.openAdvancedFiltersDialog();
      expect(dialogOpen.mock.lastCall![1].context.offerClimbFilter).toBe(true);
    });

    it('neither applies nor offers a saved climb filter to a visitor', async () => {
      persist(climbed());
      user = null;
      await render();
      expect(lastParams()['climb_filter']).toBeUndefined();
      expect(component.filtersMayHideLines()).toBe(false);

      dialogOpen.mockReturnValue({ closed$: new Subject<unknown>() });
      component.openAdvancedFiltersDialog();
      expect(dialogOpen.mock.lastCall![1].context).toMatchObject({
        offerClimbFilter: false,
        initial: { climbState: 'any' },
      });
    });

    it('does not reload a visitor list after an ascent action', async () => {
      persist(climbed());
      user = null;
      await render();
      const calls = linesService.getLines.mock.calls.length;
      actions$.next(reloadAfterAscent({ ascendedLineId: 'x' }));
      expect(linesService.getLines.mock.calls.length).toBe(calls);
    });

    it('applies the saved climb filter once the user is logged in', async () => {
      persist(climbed());
      user = null;
      await render();
      const calls = linesService.getLines.mock.calls.length;

      setUser({ id: 'user' });

      expect(linesService.getLines.mock.calls.length).toBe(calls + 1);
      expect(lastParams()['climb_filter']).toBe('climbed');
    });

    it('stops applying the climb filter after logout', async () => {
      persist(climbed());
      await render();
      expect(lastParams()['climb_filter']).toBe('climbed');

      setUser(null);

      expect(lastParams()['climb_filter']).toBeUndefined();
    });

    it('does not reload on login when no climb filter is saved', async () => {
      user = null;
      await render();
      const calls = linesService.getLines.mock.calls.length;

      setUser({ id: 'user' });

      expect(linesService.getLines.mock.calls.length).toBe(calls);
    });
  });

  it('opens the advanced filter dialog and applies its result', async () => {
    const closed$ = new Subject<unknown>();
    await render({
      distribution: { BOULDER: { FB: 3 }, SPORT: { French: 2 } },
    });
    dialogOpen.mockReturnValue({ closed$ });
    component.openAdvancedFiltersDialog();
    expect(dialogOpen.mock.lastCall![1].context).toMatchObject({
      availableScales: component.availableScales(),
      gradeFilterRange: [-2, 22],
    });
    closed$.next({
      advanced: { ...defaultLineListAdvancedFilters(), minRating: 3 },
      scaleKey: {
        label: 'other label',
        value: { lineType: LineType.SPORT, gradeScale: 'French' },
      },
      gradeFilterRange: [10, 22],
      maxGradeValue: 22,
    });
    expect(component.scaleKey).toBe(component.availableScales()[2]);
    expect(lastParams()).toMatchObject({
      grade_scale: 'French',
      min_grade: 10,
      max_grade: 22,
      min_rating: 3,
    });
  });

  it('loads again after a failed page request', async () => {
    await render();
    linesService.getLines.mockReturnValueOnce(
      throwError(() => new Error('500')),
    );
    component.toggleArchive();
    const calls = linesService.getLines.mock.calls.length;
    component.toggleArchive();
    expect(linesService.getLines.mock.calls.length).toBe(calls + 1);
  });

  it('applies a sort change made while the next page is loading', async () => {
    await render({ pages: [{ items: [line('a')], hasNext: true }] });
    const secondPage = new Subject<{ items: Line[]; hasNext: boolean }>();
    linesService.getLines.mockReturnValueOnce(secondPage);
    component.loadNextPage();
    expect(lastParams()).toMatchObject({ page: 2, order_direction: 'desc' });

    component.orderDirectionKey = component.orderDirectionOptions()[1];
    component.loadFirstPage();
    linesService.getLines.mockReturnValueOnce(
      of({ items: [line('z')], hasNext: true }),
    );
    secondPage.next({ items: [line('b')], hasNext: true });
    secondPage.complete();
    await Promise.resolve();

    // The list is loaded again in the new order instead of keeping the old one.
    expect(lastParams()).toMatchObject({ page: 1, order_direction: 'asc' });
    expect(component.lines().map((item) => item.id)).toEqual(['z']);
  });

  it('keeps the sort order and the scale when the language changes', async () => {
    const renderedLanguage$ = new BehaviorSubject('en');
    await render({
      renderedLanguage$,
      distribution: { BOULDER: { FB: 5 }, SPORT: { French: 2 } },
      pages: [
        { items: [line('a')], hasNext: true },
        { items: [line('b')], hasNext: true },
        { items: [line('c')], hasNext: false },
      ],
    });
    component.orderKey = component.orderOptions()[1];
    component.orderDirectionKey = component.orderDirectionOptions()[1];
    component.scaleKey = component.availableScales()[2];
    component.loadFirstPage();
    const loaded = { ...lastParams() };
    expect(loaded).toMatchObject({
      page: 1,
      order_by: 'name',
      order_direction: 'asc',
      grade_scale: 'French',
    });

    renderedLanguage$.next('de');

    expect(component.orderKey).toBe(component.orderOptions()[1]);
    expect(component.orderDirectionKey).toBe(
      component.orderDirectionOptions()[1],
    );
    expect(component.scaleKey).toBe(component.availableScales()[2]);
    component.loadNextPage();
    expect(lastParams()).toEqual({ ...loaded, page: 2 });
  });

  it('lists the lines when the grade distribution request fails', async () => {
    await render({
      distributionFails: true,
      pages: [{ items: [line('a')], hasNext: false }],
    });

    expect(linesService.getLines).toHaveBeenCalledTimes(1);
    expect(lastParams()).not.toHaveProperty('grade_scale');
    expect(component.lines().map((l) => l.id)).toEqual(['a']);
    expect(component.loading).toBe(component.loadingStates.DEFAULT);
  });

  it('lists the lines without a grade range when the scale bounds request fails', async () => {
    const saved: LineListFiltersPersisted = {
      advanced: defaultLineListAdvancedFilters(),
      grade: {
        scale: { lineType: LineType.BOULDER, gradeScale: 'FB' },
        range: [5, 12],
      },
    };
    persist(saved);

    await render({
      scaleFails: true,
      pages: [{ items: [line('a')], hasNext: false }],
    });

    expect(linesService.getLines).toHaveBeenCalledTimes(1);
    expect(lastParams()).not.toHaveProperty('grade_scale');
    expect(lastParams()).not.toHaveProperty('max_grade');
    expect(component.lines().map((l) => l.id)).toEqual(['a']);
    expect(component.gradeScaleBoundsLoading()).toBe(false);
    expect(component.loading).toBe(component.loadingStates.DEFAULT);
    // The saved filter is kept for the next visit.
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toEqual(saved);
  });

  describe('when the first page cannot be loaded', () => {
    function shown() {
      const element: HTMLElement = fixture.nativeElement;
      return {
        error: !!element.querySelector('[data-cy="load-error"]'),
        skeleton: !!element.querySelector('lc-line-list-skeleton'),
        emptyMessage: !!element.querySelector(
          '[hlmAlert]:not(lc-load-error *)',
        ),
        loadMore: !!element.querySelector('button[lcInfiniteScroll]'),
        lines: element.querySelectorAll('[data-cy="line-list-item"]').length,
      };
    }

    it('offers to try again instead of saying that there are no lines', async () => {
      const requests: Subject<{ items: Line[]; hasNext: boolean }>[] = [];
      await render({ realTemplate: true, distributionFails: true });
      linesService.getLines.mockImplementation(() => {
        const request = new Subject<{ items: Line[]; hasNext: boolean }>();
        requests.push(request);
        return request;
      });

      component.loadFirstPage();
      await fixture.whenStable();
      expect(shown()).toMatchObject({ error: false, skeleton: true });

      requests[0].error(new Error('500'));
      await fixture.whenStable();
      expect(shown()).toEqual({
        error: true,
        skeleton: false,
        emptyMessage: false,
        loadMore: false,
        lines: 0,
      });

      (fixture.nativeElement as HTMLElement)
        .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
        .click();
      await fixture.whenStable();
      expect(requests.length).toBe(2);
      expect(shown()).toMatchObject({ error: false, skeleton: true });

      requests[1].next({ items: [line('a')], hasNext: false });
      requests[1].complete();
      await fixture.whenStable();
      expect(shown()).toMatchObject({
        error: false,
        skeleton: false,
        emptyMessage: false,
        lines: 1,
      });
    });

    it('says that there are no lines after an empty first page', async () => {
      await render({ realTemplate: true });

      expect(shown()).toMatchObject({ error: false, emptyMessage: true });
    });
  });
});
