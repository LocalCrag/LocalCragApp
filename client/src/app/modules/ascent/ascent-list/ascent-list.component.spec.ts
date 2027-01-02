import { HttpErrorResponse } from '@angular/common/http';
import { AsyncPipe } from '@angular/common';
import {
  ApplicationInitStatus,
  NO_ERRORS_SCHEMA,
  Pipe,
  PipeTransform,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  ParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { TranslocoDirective, TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockActions } from '@ngrx/effects/testing';
import { Action } from '@ngrx/store';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { BehaviorSubject, Observable, of, Subject, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { LoadingState } from '../../../enums/loading-state';
import { Ascent } from '../../../models/ascent';
import { Line } from '../../../models/line';
import { User } from '../../../models/user';
import { Video } from '../../../models/video';
import { reloadAfterAscent } from '../../../ngrx/actions/ascent.actions';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { initialDeviceState } from '../../../ngrx/reducers/device.reducers';
import { initialInstanceSettingsState } from '../../../ngrx/reducers/instance-settings.reducers';
import { selectCurrentUser } from '../../../ngrx/selectors/auth.selectors';
import { selectGymMode } from '../../../ngrx/selectors/instance-settings.selectors';
import { LanguageService } from '../../../services/core/language.service';
import { AscentsService } from '../../../services/crud/ascents.service';
import { RegionService } from '../../../services/crud/region.service';
import { ScalesService } from '../../../services/crud/scales.service';
import { Paginated } from '../../../models/paginated';
import { CommentsDialogComponent } from '../../comments/comments-dialog/comments-dialog.component';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { AscentFormComponent } from '../ascent-form/ascent-form.component';
import { RemoveFaDialogComponent } from '../remove-fa-dialog/remove-fa-dialog.component';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { AscentListComponent } from './ascent-list.component';

@Pipe({ name: 'consensusGrade' })
class ConsensusGradeStubPipe implements PipeTransform {
  transform(): string {
    return '';
  }
}

@Pipe({ name: 'date' })
class DateStubPipe implements PipeTransform {
  transform(): string {
    return '';
  }
}

@Pipe({ name: 'downgrade' })
class DowngradeStubPipe implements PipeTransform {
  transform(): string {
    return '';
  }
}

@Pipe({ name: 'lineGrade' })
class LineGradeStubPipe implements PipeTransform {
  transform(): string {
    return '';
  }
}

@Pipe({ name: 'translateSpecialGrades' })
class TranslateSpecialGradesStubPipe implements PipeTransform {
  transform(): string {
    return '';
  }
}

@Pipe({ name: 'upgrade' })
class UpgradeStubPipe implements PipeTransform {
  transform(): string {
    return '';
  }
}

function user(id: string, moderator = false): User {
  return Object.assign(new User(), { id, moderator });
}

function ascent(id: string, extra: Partial<Ascent> = {}): Ascent {
  return Object.assign(new Ascent(), {
    id,
    line: Object.assign(new Line(), { id: `line-${id}` }),
    createdBy: user('author'),
    fa: false,
    video: null,
    commentCount: 0,
    ...extra,
  });
}

type Page = { items: Ascent[]; hasNext: boolean };

describe('AscentListComponent', () => {
  let fixture: ComponentFixture<AscentListComponent>;
  let component: AscentListComponent;
  let store: MockStore;
  let ascentsService: { getAscents: Mock; deleteAscent: Mock };
  let scalesService: { getScale: Mock };
  let regionService: { getRegionGrades: Mock };
  let dialogOpen: Mock;
  let confirmOpen: Mock;
  let actions$: Subject<Action>;
  let queryParams$: BehaviorSubject<ParamMap>;
  let navigate: Mock;

  // overrideSelector sets the result on the real selector, which outlives
  // this TestBed; clear it so other specs compute the selector again.
  afterEach(() => store?.resetSelectors());

  async function render(
    options: {
      inputs?: Record<string, unknown>;
      distribution?: Record<string, Record<string, number>>;
      pages?: Page[];
      getAscents?: Mock;
      getRegionGrades?: Mock;
      getScale?: Mock;
      currentUser?: User | null;
      gymMode?: boolean;
      query?: Record<string, string>;
      renderedLanguage$?: Observable<string>;
    } = {},
  ) {
    const pages = [...(options.pages ?? [{ items: [], hasNext: false }])];
    ascentsService = {
      getAscents:
        options.getAscents ??
        vi.fn(() => of(pages.shift() ?? { items: [], hasNext: false })),
      deleteAscent: vi.fn(() => of(null)),
    };
    scalesService = {
      getScale:
        options.getScale ??
        vi.fn(() =>
          of({
            grades: [
              { name: 'P', value: -1 },
              { name: '6A', value: 10 },
              { name: '8A', value: 22 },
            ],
          }),
        ),
    };
    regionService = {
      getRegionGrades:
        options.getRegionGrades ??
        vi.fn(() => of(options.distribution ?? { BOULDER: { FB: 5 } })),
    };
    dialogOpen = vi.fn(() => ({ closed$: new Subject() }));
    confirmOpen = vi.fn();
    actions$ = new Subject<Action>();
    queryParams$ = new BehaviorSubject(convertToParamMap(options.query ?? {}));
    const route = {
      queryParamMap: queryParams$,
      get snapshot() {
        return { queryParamMap: queryParams$.value };
      },
    };
    await TestBed.configureTestingModule({
      imports: [
        AscentListComponent,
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
            auth: { authResolved: true, user: null },
            device: initialDeviceState,
            instanceSettings: initialInstanceSettingsState,
          },
        }),
        provideMockActions(() => actions$ as Observable<Action>),
        { provide: ActivatedRoute, useValue: route },
        { provide: AscentsService, useValue: ascentsService },
        { provide: ScalesService, useValue: scalesService },
        { provide: RegionService, useValue: regionService },
        {
          provide: LanguageService,
          useValue: {
            renderedLanguage$: options.renderedLanguage$ ?? of(true),
            calculatedLanguage: 'en',
          },
        },
        { provide: HlmDialogService, useValue: { open: dialogOpen } },
        { provide: ConfirmDialogService, useValue: { open: confirmOpen } },
      ],
    })
      // The rows pull in avatars, grade pipes and social wrappers; the
      // decisions under test live in the component class.
      .overrideTemplate(AscentListComponent, '')
      .compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    store = TestBed.inject(MockStore);
    store.overrideSelector(selectCurrentUser, options.currentUser ?? null);
    store.overrideSelector(selectGymMode, options.gymMode ?? false);
    store.refreshState();
    navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true) as Mock;
    fixture = TestBed.createComponent(AscentListComponent);
    component = fixture.componentInstance;
    for (const [key, value] of Object.entries(options.inputs ?? {})) {
      fixture.componentRef.setInput(key, value);
    }
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function lastParams(): Record<string, unknown> {
    return ascentsService.getAscents.mock.lastCall![0];
  }

  describe('bootstrapping', () => {
    it('loads region grades and defaults to the only scale with its bounds', async () => {
      await render({ inputs: { cragId: 'crag-1' } });
      expect(regionService.getRegionGrades).toHaveBeenCalledTimes(1);
      expect(component.availableScales().map((s) => s.value)).toEqual([
        undefined,
        { lineType: 'BOULDER', gradeScale: 'FB' },
      ]);
      expect(scalesService.getScale).toHaveBeenCalledWith('BOULDER', 'FB');
      expect(component.maxGradeValue()).toBe(22);
      expect(ascentsService.getAscents).toHaveBeenCalledTimes(1);
      expect(lastParams()).toEqual({
        page: 1,
        order_by: 'time_created',
        order_direction: 'desc',
        per_page: 10,
        min_grade: 0,
        max_grade: 22,
        line_type: 'BOULDER',
        grade_scale: 'FB',
        crag_id: 'crag-1',
      });
    });

    it('selects ALL without grade bounds when several scales exist', async () => {
      await render({
        distribution: {
          BOULDER: { FB: 3 },
          SPORT: { UIAA: 2, FR: 0 },
        },
      });
      expect(component.availableScales()).toHaveLength(3);
      expect(component.scaleKey.value).toBeUndefined();
      expect(scalesService.getScale).not.toHaveBeenCalled();
      expect(lastParams()['min_grade']).toBeUndefined();
      expect(lastParams()['line_type']).toBeUndefined();
    });

    it('offers ordering by grade only when grade filtering is enabled', async () => {
      await render();
      expect(component.orderOptions().map((o) => o.value)).toEqual([
        'time_created',
        'ascent_date',
        'grade_value',
      ]);
    });

    it('waits for the line id when grade filtering is disabled', async () => {
      await render({ inputs: { disableGradeOrderAndFiltering: true } });
      expect(regionService.getRegionGrades).not.toHaveBeenCalled();
      expect(ascentsService.getAscents).not.toHaveBeenCalled();
      expect(component.orderOptions().map((o) => o.value)).toEqual([
        'time_created',
        'ascent_date',
      ]);

      fixture.componentRef.setInput('lineId', 'line-1');
      fixture.detectChanges();
      expect(ascentsService.getAscents).toHaveBeenCalledTimes(1);
      expect(lastParams()).toEqual({
        page: 1,
        order_by: 'time_created',
        order_direction: 'desc',
        per_page: 10,
        line_id: 'line-1',
      });
    });

    it('waits for the parent and loads once it is ready', async () => {
      await render({
        inputs: {
          parentLoading: true,
          disableGradeOrderAndFiltering: true,
        },
      });
      expect(ascentsService.getAscents).not.toHaveBeenCalled();

      fixture.componentRef.setInput('lineId', 'line-1');
      fixture.componentRef.setInput('parentLoading', false);
      fixture.detectChanges();
      expect(ascentsService.getAscents).toHaveBeenCalledTimes(1);
      expect(lastParams()['line_id']).toBe('line-1');
    });

    it('clears the list and reloads when the parent reloads its scope', async () => {
      await render({
        inputs: { disableGradeOrderAndFiltering: true, lineId: 'line-1' },
        pages: [
          { items: [ascent('a')], hasNext: false },
          { items: [ascent('b')], hasNext: false },
        ],
      });
      expect(component.ascents()!.map((a) => a.id)).toEqual(['a']);

      fixture.componentRef.setInput('parentLoading', true);
      fixture.detectChanges();
      expect(component.ascents()).toBeUndefined();

      fixture.componentRef.setInput('lineId', 'line-2');
      fixture.componentRef.setInput('parentLoading', false);
      fixture.detectChanges();
      expect(ascentsService.getAscents).toHaveBeenCalledTimes(2);
      expect(lastParams()['line_id']).toBe('line-2');
      expect(component.ascents()!.map((a) => a.id)).toEqual(['b']);
    });

    it('reloads when the scope changes without the parent reloading', async () => {
      await render({ inputs: { cragId: 'crag-1' } });
      fixture.componentRef.setInput('cragId', 'crag-2');
      fixture.detectChanges();
      expect(ascentsService.getAscents).toHaveBeenCalledTimes(2);
      expect(lastParams()['crag_id']).toBe('crag-2');
    });
  });

  describe('query params', () => {
    it('sends every scope and the active toggles', async () => {
      await render({
        inputs: {
          user: user('u1'),
          cragId: 'c',
          sectorId: 's',
          areaId: 'a',
          lineId: 'l',
        },
      });
      component.filterFlash = true;
      component.filterFa = true;
      component.filterWithKneepad = true;
      component.loadFirstPage();
      expect(lastParams()).toMatchObject({
        user_id: 'u1',
        crag_id: 'c',
        sector_id: 's',
        area_id: 'a',
        line_id: 'l',
        flash: true,
        fa: true,
        with_kneepad: true,
      });
    });

    it('ignores the FA filter in gym mode', async () => {
      await render({ gymMode: true });
      component.filterFa = true;
      component.loadFirstPage();
      expect(lastParams()['fa']).toBeUndefined();
    });

    it('reloads after the slider only when the range changed', async () => {
      await render();
      component.reloadOnSlideEnd();
      expect(ascentsService.getAscents).toHaveBeenCalledTimes(1);

      component.gradeFilterRange = [10, 22];
      component.reloadOnSlideEnd();
      expect(ascentsService.getAscents).toHaveBeenCalledTimes(2);
      expect(lastParams()).toMatchObject({ min_grade: 10, max_grade: 22 });

      component.reloadOnSlideEnd();
      expect(ascentsService.getAscents).toHaveBeenCalledTimes(2);
    });

    it('resets the range to the bounds of a newly selected scale', async () => {
      await render({
        distribution: { BOULDER: { FB: 3 }, SPORT: { UIAA: 2 } },
      });
      component.scaleKey = component.availableScales()[2];
      component.selectScale();
      expect(scalesService.getScale).toHaveBeenCalledWith('SPORT', 'UIAA');
      expect(component.gradeFilterRange).toEqual([0, 22]);
      expect(lastParams()).toMatchObject({
        line_type: 'SPORT',
        grade_scale: 'UIAA',
        min_grade: 0,
        max_grade: 22,
      });

      component.scaleKey = component.availableScales()[0];
      component.selectScale();
      expect(component.gradeFilterRange).toEqual([0, null]);
      expect(lastParams()['line_type']).toBeUndefined();
    });
  });

  describe('paging', () => {
    it('appends pages and stops when there is no next page', async () => {
      await render({
        pages: [
          { items: [ascent('a'), ascent('b')], hasNext: true },
          { items: [ascent('c')], hasNext: false },
        ],
      });
      component.loadNextPage();
      expect(lastParams()['page']).toBe(2);
      expect(component.ascents()!.map((a) => a.id)).toEqual(['a', 'b', 'c']);
      expect(component.hasNextPage).toBe(false);

      component.loadNextPage();
      expect(ascentsService.getAscents).toHaveBeenCalledTimes(2);
    });

    it('queues a reload requested while a page is loading', async () => {
      const responses: Subject<Paginated<Ascent>>[] = [];
      const getAscents = vi.fn(() => {
        const response = new Subject<Paginated<Ascent>>();
        responses.push(response);
        return response;
      });
      await render({ getAscents });
      expect(component.loading).toBe(LoadingState.LOADING);

      component.filterFlash = true;
      component.loadFirstPage();
      expect(getAscents).toHaveBeenCalledTimes(1);

      responses[0].next({ items: [ascent('old')], hasNext: true } as never);
      expect(getAscents).toHaveBeenCalledTimes(2);
      expect(lastParams()).toMatchObject({ page: 1, flash: true });
      responses[1].next({ items: [ascent('new')], hasNext: false } as never);
      expect(component.ascents()!.map((a) => a.id)).toEqual(['new']);
    });

    it('reloads after an ascent was logged or deleted elsewhere', async () => {
      await render();
      actions$.next(reloadAfterAscent({ ascendedLineId: 'l' }));
      expect(ascentsService.getAscents).toHaveBeenCalledTimes(2);
    });

    it('loads again after a failed page request', async () => {
      let fail = true;
      const getAscents = vi.fn(() =>
        fail
          ? throwError(() => new Error('offline'))
          : of({ items: [ascent('a')], hasNext: false }),
      );
      await render({ getAscents });
      fail = false;
      component.loadFirstPage();
      expect(getAscents).toHaveBeenCalledTimes(2);
      expect(component.ascents()!.map((a) => a.id)).toEqual(['a']);
    });

    it('lists the ascents without the scale filter when the region grades fail', async () => {
      await render({
        inputs: { cragId: 'crag-1' },
        pages: [{ items: [ascent('a')], hasNext: false }],
        getRegionGrades: vi.fn(() => throwError(() => new Error('offline'))),
      });

      expect(component.loading).toBe(LoadingState.DEFAULT);
      expect(component.ascents()!.map((a) => a.id)).toEqual(['a']);
      expect(lastParams()['line_type']).toBeUndefined();
      expect(lastParams()['crag_id']).toBe('crag-1');
    });

    it('lists the ascents without grade bounds when the scale fails', async () => {
      await render({
        pages: [{ items: [ascent('a')], hasNext: false }],
        getScale: vi.fn(() => throwError(() => new Error('offline'))),
      });

      expect(component.loading).toBe(LoadingState.DEFAULT);
      expect(component.ascents()!.map((a) => a.id)).toEqual(['a']);
      expect(lastParams()['grade_scale']).toBe('FB');
      expect(lastParams()['max_grade']).toBeUndefined();
    });
  });

  describe('actions and permissions', () => {
    it('shows no actions to anonymous visitors', async () => {
      await render();
      expect(component.canShowAscentActions(ascent('a'))).toBe(false);
    });

    it('lets the author edit and delete their ascent', async () => {
      await render({ currentUser: user('author') });
      const own = ascent('a', { fa: true, video: new Video() });
      expect(component.canShowAscentActions(own)).toBe(true);
      component.openAscentActionsMenu(new Event('click'), own);
      expect(component.ascentActionItems.map((i) => i.id)).toEqual([
        'edit-ascent',
        'delete-ascent',
      ]);

      component.ascentActionItems[0].command!({} as never);
      expect(dialogOpen).toHaveBeenCalledWith(
        AscentFormComponent,
        expect.objectContaining({ context: { ascent: own } }),
      );
    });

    it('lets moderators moderate videos and FA tags of other users', async () => {
      await render({ currentUser: user('mod', true) });
      const other = ascent('a', { fa: true, video: new Video() });
      expect(component.canShowAscentActions(other)).toBe(true);
      component.openAscentActionsMenu(new Event('click'), other);
      expect(component.ascentActionItems.map((i) => i.id)).toEqual([
        'edit-ascent-video',
        'remove-ascent-video',
        'remove-fa-tag',
      ]);

      component.ascentActionItems[2].command!({} as never);
      expect(dialogOpen).toHaveBeenCalledWith(
        RemoveFaDialogComponent,
        expect.objectContaining({ context: { ascent: other } }),
      );
    });

    it('hides the FA moderation in gym mode and for plain ascents', async () => {
      await render({ currentUser: user('mod', true), gymMode: true });
      expect(component.canShowAscentActions(ascent('a', { fa: true }))).toBe(
        false,
      );
      expect(component.canShowAscentActions(ascent('b'))).toBe(false);
    });

    it('hides actions from other members', async () => {
      await render({ currentUser: user('someone') });
      expect(
        component.canShowAscentActions(
          ascent('a', { fa: true, video: new Video() }),
        ),
      ).toBe(false);
    });

    it('deletes after confirmation and asks for a reload', async () => {
      await render({ currentUser: user('author') });
      const dispatch = vi.spyOn(store, 'dispatch');
      const target = ascent('a');
      component.confirmDeleteAscent(target);
      expect(confirmOpen).toHaveBeenCalledWith(
        expect.objectContaining({ destructive: true }),
      );
      expect(ascentsService.deleteAscent).not.toHaveBeenCalled();

      confirmOpen.mock.lastCall![0].accept();
      expect(ascentsService.deleteAscent).toHaveBeenCalledWith(target);
      expect(dispatch).toHaveBeenCalledWith(
        toastNotification('ASCENT_DELETED'),
      );
      expect(dispatch).toHaveBeenCalledWith(
        reloadAfterAscent({ ascendedLineId: 'line-a' }),
      );
    });

    it('applies a moderated video when the dialog returns one', async () => {
      await render({
        currentUser: user('mod', true),
        pages: [
          { items: [ascent('a', { video: new Video() })], hasNext: false },
        ],
      });
      const closed$ = new Subject<Video | null | undefined>();
      dialogOpen.mockReturnValue({ closed$ });
      const target = component.ascents()![0];

      component.openRemoveAscentVideoDialog(target);
      expect(dialogOpen.mock.lastCall![1].context).toMatchObject({
        ascentId: 'a',
        removing: true,
      });
      closed$.next(null);
      expect(target.video).toBeNull();
      expect(component.ascents()![0]).toBe(target);
    });

    it('keeps the video when the dialog is dismissed', async () => {
      const video = new Video();
      await render({
        pages: [{ items: [ascent('a', { video })], hasNext: false }],
      });
      const closed$ = new Subject<Video | null | undefined>();
      dialogOpen.mockReturnValue({ closed$ });
      const target = component.ascents()![0];
      component.openAscentVideoDialog(target);
      closed$.next(undefined);
      expect(target.video).toBe(video);
    });

    it('updates the comment count from the comments dialog', async () => {
      await render({ pages: [{ items: [ascent('a')], hasNext: false }] });
      const before = component.ascents();
      component.openAscentComments(before![0]);
      const [type, config] = dialogOpen.mock.lastCall!;
      expect(type).toBe(CommentsDialogComponent);
      config.context.onCountChange(4);
      expect(before![0].commentCount).toBe(4);
      expect(component.ascents()).not.toBe(before);
    });
  });

  describe('ascent deep links', () => {
    it('opens the comments of a linked ascent and clears the query', async () => {
      await render({
        query: { ascent: 'b' },
        pages: [{ items: [ascent('a'), ascent('b')], hasNext: false }],
      });
      expect(dialogOpen).toHaveBeenCalledTimes(1);
      expect(dialogOpen.mock.lastCall![0]).toBe(CommentsDialogComponent);
      expect(dialogOpen.mock.lastCall![1].context.object.id).toBe('b');
      expect(navigate).toHaveBeenCalledWith(
        [],
        expect.objectContaining({
          queryParams: { ascent: null },
          preserveFragment: true,
          replaceUrl: true,
        }),
      );
    });

    it('pages until the linked ascent is found', async () => {
      await render({
        query: { ascent: 'c' },
        pages: [
          { items: [ascent('a')], hasNext: true },
          { items: [ascent('b')], hasNext: true },
          { items: [ascent('c')], hasNext: true },
        ],
      });
      expect(ascentsService.getAscents).toHaveBeenCalledTimes(3);
      expect(dialogOpen.mock.lastCall![1].context.object.id).toBe('c');
    });

    it('drops a link to an ascent that is not in the list', async () => {
      await render({
        query: { ascent: 'gone' },
        pages: [{ items: [ascent('a')], hasNext: false }],
      });
      expect(dialogOpen).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledTimes(1);

      actions$.next(reloadAfterAscent({ ascendedLineId: 'l' }));
      expect(dialogOpen).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledTimes(1);
    });

    it('opens the dialog only once per link', async () => {
      await render({
        query: { ascent: 'a' },
        pages: [
          { items: [ascent('a')], hasNext: false },
          { items: [ascent('a')], hasNext: false },
        ],
      });
      // The route still reports the param until the navigation lands.
      actions$.next(reloadAfterAscent({ ascendedLineId: 'l' }));
      expect(dialogOpen).toHaveBeenCalledTimes(1);
    });
  });

  it('keeps the sort order when the language changes', async () => {
    const renderedLanguage$ = new BehaviorSubject('en');
    await render({
      renderedLanguage$,
      pages: [
        { items: [ascent('a')], hasNext: true },
        { items: [ascent('b')], hasNext: true },
        { items: [ascent('c')], hasNext: false },
      ],
    });
    component.orderKey = component.orderOptions()[2];
    component.orderDirectionKey = component.orderDirectionOptions()[1];
    component.loadFirstPage();
    const loaded = { ...lastParams() };
    expect(loaded).toMatchObject({
      page: 1,
      order_by: 'grade_value',
      order_direction: 'asc',
    });

    renderedLanguage$.next('de');

    expect(component.orderKey).toBe(component.orderOptions()[2]);
    expect(component.orderDirectionKey).toBe(
      component.orderDirectionOptions()[1],
    );
    component.loadNextPage();
    expect(lastParams()).toEqual({ ...loaded, page: 2 });
  });
});

describe('AscentListComponent rendered', () => {
  let fixture: ComponentFixture<AscentListComponent>;
  let requests: Subject<Page>[];

  beforeEach(async () => {
    requests = [];
    // Only the states of the list are under test, not its filters and rows.
    TestBed.overrideComponent(AscentListComponent, {
      set: {
        imports: [
          LoadErrorComponent,
          TranslocoDirective,
          AsyncPipe,
          ConsensusGradeStubPipe,
          DateStubPipe,
          DowngradeStubPipe,
          LineGradeStubPipe,
          TranslateSpecialGradesStubPipe,
          UpgradeStubPipe,
        ],
        schemas: [NO_ERRORS_SCHEMA],
      },
    });
    await TestBed.configureTestingModule({
      imports: [
        AscentListComponent,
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
            auth: { authResolved: true, user: null },
            device: initialDeviceState,
            instanceSettings: initialInstanceSettingsState,
          },
        }),
        provideMockActions(() => new Subject<Action>()),
        {
          provide: AscentsService,
          useValue: {
            getAscents: () => {
              const request = new Subject<Page>();
              requests.push(request);
              return request;
            },
          },
        },
        {
          provide: ScalesService,
          useValue: {
            getScale: () => of(null),
            gradeNameByValue: () => of(''),
          },
        },
        {
          provide: RegionService,
          useValue: { getRegionGrades: () => of({}) },
        },
        {
          provide: LanguageService,
          useValue: { renderedLanguage$: of(true), calculatedLanguage: 'en' },
        },
        { provide: HlmDialogService, useValue: { open: vi.fn() } },
        { provide: ConfirmDialogService, useValue: { open: vi.fn() } },
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(AscentListComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  function shown() {
    const element = fixture.nativeElement as HTMLElement;
    return {
      skeleton: !!element.querySelector('lc-ascent-list-skeleton'),
      error: !!element.querySelector('[data-cy="load-error"]'),
      empty: !!element.querySelector('[hlmAlert]:not([variant])'),
      rows: element.querySelectorAll('[data-cy="ascent-list-item"]').length,
      loadMore: !!element.querySelector('button[lcInfiniteScroll]'),
    };
  }

  it('offers to try again when the first page cannot be loaded', async () => {
    expect(shown()).toEqual({
      skeleton: true,
      error: false,
      empty: false,
      rows: 0,
      loadMore: true,
    });

    requests[0].error(new HttpErrorResponse({ status: 500 }));
    await fixture.whenStable();

    // The "load more" trigger asks for the next page whenever it is on
    // screen: it must be gone, or the failed page is requested in a loop.
    expect(
      (fixture.nativeElement as HTMLElement).querySelector(
        '[lcInfiniteScroll]',
      ),
    ).toBeNull();
    expect(requests.length).toBe(1);

    expect(shown()).toEqual({
      skeleton: false,
      error: true,
      empty: false,
      rows: 0,
      loadMore: false,
    });

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual({
      skeleton: true,
      error: false,
      empty: false,
      rows: 0,
      loadMore: true,
    });

    requests[1].next({ items: [ascent('a1')], hasNext: false });
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({
      skeleton: false,
      error: false,
      empty: false,
      rows: 1,
      loadMore: false,
    });
  });

  it('says that there are no ascents only after an empty page was loaded', async () => {
    requests[0].next({ items: [], hasNext: false });
    requests[0].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({
      skeleton: false,
      error: false,
      empty: true,
      rows: 0,
      loadMore: false,
    });
  });
});
