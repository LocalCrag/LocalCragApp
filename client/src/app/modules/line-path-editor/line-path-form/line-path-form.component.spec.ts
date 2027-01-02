import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationInitStatus } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { config, of, Subject, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { LoadingState } from '../../../enums/loading-state';
import { Line } from '../../../models/line';
import { LinePath } from '../../../models/line-path';
import { TopoImage } from '../../../models/topo-image';
import { User } from '../../../models/user';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { initialDeviceState } from '../../../ngrx/reducers/device.reducers';
import { initialInstanceSettingsState } from '../../../ngrx/reducers/instance-settings.reducers';
import { LinePathsService } from '../../../services/crud/line-paths.service';
import { LinesService } from '../../../services/crud/lines.service';
import { TopoImagesService } from '../../../services/crud/topo-images.service';
import { TabuArea } from '../../../utility/topo/tabu-holds';
import { LinePathFormComponent } from './line-path-form.component';

const ME = 'me';

function line(
  id: string,
  extra: Partial<Pick<Line, 'publicationStatus' | 'createdById'>> = {},
): Line {
  return Object.assign(new Line(), {
    id,
    name: id,
    slug: id,
    publicationStatus: 'published',
    createdById: 'someone',
    ...extra,
  });
}

function linePath(
  id: string,
  forLine: Line,
  orderIndex: number,
  path: number[] = [0, 0, 10, 10],
  tabuAreaIds: string[] = [],
): LinePath {
  return Object.assign(new LinePath(), {
    id,
    line: forLine,
    orderIndex,
    path,
    tabuAreaIds,
  });
}

const TRIANGLE = [0, 0, 10, 0, 0, 10];

describe('LinePathFormComponent', () => {
  let fixture: ComponentFixture<LinePathFormComponent>;
  let component: LinePathFormComponent;
  let store: MockStore;
  let dispatch: Mock;
  let navigate: Mock;
  let linesService: { getLinesForLineEditor: Mock };
  let topoImagesService: { getTopoImage: Mock };
  let linePathsService: { syncLinePaths: Mock };
  let sync$: Subject<LinePath[]>;

  async function render(
    options: {
      lines?: Line[];
      topoImage?: Partial<TopoImage>;
      user?: User | null;
      gymMode?: boolean;
      query?: Record<string, string>;
      inputs?: Record<string, unknown>;
      topoImageError?: unknown;
      /** Renders the real template. Most tests only need the class. */
      realTemplate?: boolean;
    } = {},
  ) {
    const topoImage = Object.assign(new TopoImage(), {
      id: 'topo-1',
      publicationStatus: 'published',
      createdById: 'someone',
      linePaths: [],
      tabuAreas: [],
      ...options.topoImage,
    });
    linesService = {
      getLinesForLineEditor: vi.fn(() => of(options.lines ?? [])),
    };
    topoImagesService = {
      getTopoImage: vi.fn(() =>
        options.topoImageError
          ? throwError(() => options.topoImageError)
          : of(topoImage),
      ),
    };
    sync$ = new Subject<LinePath[]>();
    linePathsService = { syncLinePaths: vi.fn(() => sync$) };
    const user =
      options.user === undefined
        ? Object.assign(new User(), { id: ME, moderator: true })
        : options.user;
    const testBed = TestBed.configureTestingModule({
      imports: [
        LinePathFormComponent,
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
              instanceName: 'Crag',
              gymMode: options.gymMode ?? false,
            },
          },
        }),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({
                'crag-slug': 'crag',
                'sector-slug': 'sector',
                'area-slug': 'area',
                'topo-image-id': 'topo-1',
              }),
              queryParamMap: convertToParamMap(options.query ?? {}),
            },
          },
        },
        { provide: LinesService, useValue: linesService },
        { provide: TopoImagesService, useValue: topoImagesService },
        { provide: LinePathsService, useValue: linePathsService },
      ],
    });
    if (!options.realTemplate) {
      // The canvas editor needs a real image; the decisions under test live
      // in the component class.
      testBed.overrideTemplate(LinePathFormComponent, '');
    }
    await testBed.compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    store = TestBed.inject(MockStore);
    dispatch = vi.spyOn(store, 'dispatch') as Mock;
    navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true) as Mock;
    fixture = TestBed.createComponent(LinePathFormComponent);
    component = fixture.componentInstance;
    for (const [key, value] of Object.entries(options.inputs ?? {})) {
      fixture.componentRef.setInput(key, value);
    }
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function selectedLine(): Line {
    return component.linePathForm.get('line')!.value;
  }

  function orderedIds(): string[] {
    return component.orderedDrafts().map((d) => d.line.id);
  }

  function toasts(): string[] {
    return dispatch.mock.calls
      .map(([action]) => action)
      .filter((action) => action.type === toastNotification.type)
      .map((action) => action.notificationKey);
  }

  function synced(): { linePaths: LinePath[]; tabuAreas: TabuArea[] } {
    const [linePaths, topoImageId, tabuAreas] =
      linePathsService.syncLinePaths.mock.lastCall!;
    expect(topoImageId).toBe('topo-1');
    return { linePaths, tabuAreas };
  }

  describe('loading', () => {
    it('lets moderators draw published lines and their own drafts', async () => {
      const a = line('a');
      const b = line('b');
      await render({
        lines: [
          a,
          b,
          line('mine', { publicationStatus: 'draft', createdById: ME }),
          line('theirs', { publicationStatus: 'draft' }),
        ],
        topoImage: { linePaths: [linePath('lp-a', a, 0)] },
      });
      expect(linesService.getLinesForLineEditor).toHaveBeenCalledWith('area');
      expect(topoImagesService.getTopoImage).toHaveBeenCalledWith('topo-1');
      expect(component.lines().map((l) => l.id)).toEqual(['a', 'b', 'mine']);
      expect(component.canOnlyDrawOwnDrafts()).toBe(false);
      expect(orderedIds()).toEqual(['a']);
      expect(component.getLineNumber(a)).toBe(1);
      // The first line without a path is preselected.
      expect(selectedLine().id).toBe('b');
      expect(component.linePathForm.get('path')!.value).toEqual([]);
      expect(component.loadingState()).toBe(LoadingState.DEFAULT);
      expect(component.editorTopoImage()!.linePaths).toHaveLength(1);
    });

    it('preselects the line from the query string with its path', async () => {
      const a = line('a');
      await render({
        lines: [a, line('b')],
        topoImage: { linePaths: [linePath('lp-a', a, 0, [1, 2, 3, 4])] },
        query: { line: 'a' },
      });
      expect(selectedLine().id).toBe('a');
      expect(component.linePathForm.get('path')!.value).toEqual([1, 2, 3, 4]);
      // The selected line is drawn by the editor, not as a background path.
      expect(component.editorTopoImage()!.linePaths).toHaveLength(0);
    });

    it('limits members to their own draft lines and keeps other paths', async () => {
      const mine = line('mine', {
        publicationStatus: 'draft',
        createdById: ME,
      });
      const published = line('published');
      await render({
        user: Object.assign(new User(), { id: ME, moderator: false }),
        lines: [published, mine],
        topoImage: {
          linePaths: [linePath('lp-p', published, 0, [0, 0, 1, 1], ['t1'])],
          tabuAreas: [{ id: 't1', path: TRIANGLE }],
        },
      });
      expect(component.canOnlyDrawOwnDrafts()).toBe(true);
      expect(component.lines().map((l) => l.id)).toEqual(['mine']);
      expect(orderedIds()).toEqual([]);
      expect(component.tabuAreaIdsOnSkippedPaths).toEqual(new Set(['t1']));
    });

    it('reports when there is no line to draw', async () => {
      await render({
        user: Object.assign(new User(), { id: ME, moderator: false }),
        lines: [line('published')],
      });
      expect(component.noSelectableLines()).toBe(true);
      expect(component.loadingState()).toBe(LoadingState.DEFAULT);
    });

    it('sends moderators to the suggestions of a foreign draft image', async () => {
      await render({
        lines: [line('a')],
        topoImage: { publicationStatus: 'draft' },
      });
      expect(navigate).toHaveBeenCalledWith(['/suggestions'], {
        queryParams: { topoImage: 'topo-1' },
      });
      expect(component.lines()).toEqual([]);
    });

    it('sends members back to the topo images of a foreign draft image', async () => {
      await render({
        user: Object.assign(new User(), { id: ME, moderator: false }),
        lines: [line('a')],
        topoImage: { publicationStatus: 'draft' },
      });
      expect(navigate).toHaveBeenCalledWith([
        '/topo',
        'crag',
        'sector',
        'area',
        'topo-images',
      ]);
    });

    it('opens the editor for a draft image the user created', async () => {
      await render({
        user: Object.assign(new User(), { id: ME, moderator: false }),
        lines: [line('mine', { publicationStatus: 'draft', createdById: ME })],
        topoImage: { publicationStatus: 'draft', createdById: ME },
      });
      expect(navigate).not.toHaveBeenCalled();
      expect(selectedLine().id).toBe('mine');
    });

    it('sets the browser title unless embedded', async () => {
      await render({ lines: [line('a')] });
      expect(TestBed.inject(Title).getTitle()).toBe(
        'manageLinePathsBrowserTitle - Crag',
      );
    });

    it('reloads when an embedded parent selects another image', async () => {
      await render({ lines: [line('a')], inputs: { embedded: true } });
      expect(topoImagesService.getTopoImage).toHaveBeenCalledTimes(1);
      fixture.componentRef.setInput('selectedTopoImageId', 'topo-2');
      fixture.detectChanges();
      expect(topoImagesService.getTopoImage).toHaveBeenLastCalledWith('topo-2');
    });
  });

  describe('drawing', () => {
    it('numbers a newly drawn line after the existing ones', async () => {
      const a = line('a');
      const b = line('b');
      await render({
        lines: [a, b],
        topoImage: { linePaths: [linePath('lp-a', a, 0)] },
      });
      component.onPathChange([5, 5, 20, 20]);
      expect(orderedIds()).toEqual(['a', 'b']);
      expect(component.getLineNumber(b)).toBe(2);
      expect(component.isSelectedLineDrawn()).toBe(true);
    });

    it('keeps each line draft when switching lines', async () => {
      const a = line('a');
      const b = line('b');
      await render({ lines: [a, b] });
      expect(selectedLine().id).toBe('a');
      component.onPathChange([1, 1, 2, 2]);

      component.linePathForm.patchValue({ line: b }, { emitEvent: false });
      component.onLineChange(b);
      expect(component.selectedLineId()).toBe('b');
      expect(component.linePathForm.get('path')!.value).toEqual([]);

      component.selectDraft(component.orderedDrafts()[0]);
      expect(component.selectedLineId()).toBe('a');
      expect(component.linePathForm.get('path')!.value).toEqual([1, 1, 2, 2]);
    });

    it('does not leave a line with a single anchor outdoors', async () => {
      const a = line('a');
      const b = line('b');
      await render({ lines: [a, b] });
      component.onPathChange([1, 1]);
      component.linePathForm.patchValue({ line: b }, { emitEvent: false });
      component.onLineChange(b);
      expect(toasts()).toEqual(['LINE_PATH_SINGLE_ANCHOR']);
      expect(component.selectedLineId()).toBe('a');
      expect(selectedLine().id).toBe('a');
      expect(component.linePathForm.get('path')!.valid).toBe(false);
    });

    it('accepts a single anchor in gym mode', async () => {
      await render({ lines: [line('a')], gymMode: true });
      component.onPathChange([1, 1]);
      expect(component.linePathForm.get('path')!.valid).toBe(true);
      expect(orderedIds()).toEqual(['a']);

      component.saveAllLinePaths();
      expect(synced().linePaths.map((lp) => lp.path)).toEqual([[1, 1]]);
    });

    it('lets moderators reorder drafts within bounds', async () => {
      const a = line('a');
      const b = line('b');
      await render({
        lines: [a, b],
        topoImage: {
          linePaths: [linePath('lp-a', a, 0), linePath('lp-b', b, 1)],
        },
      });
      component.moveDraft(0, -1);
      component.moveDraft(1, 1);
      expect(orderedIds()).toEqual(['a', 'b']);

      component.moveDraft(1, -1);
      expect(orderedIds()).toEqual(['b', 'a']);
      expect(component.getLineNumber(b)).toBe(1);

      component.onDraftDrop({ previousIndex: 0, currentIndex: 1 } as never);
      expect(orderedIds()).toEqual(['a', 'b']);
    });

    it('does not let members reorder', async () => {
      const lines = ['x', 'y'].map((id) =>
        line(id, { publicationStatus: 'draft', createdById: ME }),
      );
      await render({
        user: Object.assign(new User(), { id: ME, moderator: false }),
        lines,
        topoImage: {
          linePaths: [
            linePath('lp-x', lines[0], 0),
            linePath('lp-y', lines[1], 1),
          ],
        },
      });
      component.moveDraft(1, -1);
      component.onDraftDrop({ previousIndex: 1, currentIndex: 0 } as never);
      expect(orderedIds()).toEqual(['x', 'y']);
    });
  });

  describe('tabu areas', () => {
    it('assigns tabu areas only to a drawn line', async () => {
      await render({
        lines: [line('a')],
        topoImage: { tabuAreas: [{ id: 't1', path: TRIANGLE }] },
      });
      component.onTabuCheckboxChange('t1', true);
      expect(component.isTabuAssignedToSelectedLine('t1')).toBe(false);

      component.onPathChange([1, 1, 2, 2]);
      component.onTabuCheckboxChange('t1', { checked: true });
      expect(component.isTabuAssignedToSelectedLine('t1')).toBe(true);
      expect(component.orderedDrafts()[0].tabuAreaIds).toEqual(['t1']);

      component.onTabuAssignmentToggle({ areaId: 't1', assigned: false });
      expect(component.isTabuAssignedToSelectedLine('t1')).toBe(false);
    });

    it('removes a deleted tabu area from every draft', async () => {
      const a = line('a');
      const b = line('b');
      await render({
        lines: [a, b, line('c')],
        topoImage: {
          linePaths: [
            linePath('lp-a', a, 0, [0, 0, 1, 1], ['t1']),
            linePath('lp-b', b, 1, [0, 0, 1, 1], ['t1', 't2']),
          ],
          tabuAreas: [
            { id: 't1', path: TRIANGLE },
            { id: 't2', path: TRIANGLE },
          ],
        },
      });
      expect(selectedLine().id).toBe('c');
      component.onTabuAreaDeleted('t1');
      expect(component.allTabuAreas().map((t) => t.id)).toEqual(['t2']);
      expect(component.linePathForm.get('tabuAreaIds')!.value).toEqual([]);
      expect(component.orderedDrafts().map((d) => d.tabuAreaIds)).toEqual([
        [],
        ['t2'],
      ]);

      component.saveAllLinePaths();
      const { linePaths, tabuAreas } = synced();
      expect(tabuAreas.map((t) => t.id)).toEqual(['t2']);
      expect(linePaths.map((lp) => lp.tabuAreaIds)).toEqual([[], ['t2']]);
    });

    it('keeps the tabu areas of the preselected line when another is assigned', async () => {
      const a = line('a');
      await render({
        lines: [a],
        topoImage: {
          linePaths: [linePath('lp-a', a, 0, [0, 0, 1, 1], ['t1'])],
          tabuAreas: [
            { id: 't1', path: TRIANGLE },
            { id: 't2', path: TRIANGLE },
          ],
        },
      });
      expect(component.isTabuAssignedToSelectedLine('t1')).toBe(true);
      component.onTabuCheckboxChange('t2', true);
      expect(component.linePathForm.get('tabuAreaIds')!.value).toEqual([
        't1',
        't2',
      ]);
    });

    it('protects tabu areas used by lines the user cannot edit', async () => {
      const mine = line('mine', {
        publicationStatus: 'draft',
        createdById: ME,
      });
      const published = line('published');
      const skipped = { id: 'skipped', path: TRIANGLE };
      const original = { id: 'original', path: TRIANGLE };
      await render({
        user: Object.assign(new User(), { id: ME, moderator: false }),
        lines: [published, mine],
        topoImage: {
          linePaths: [
            linePath('lp-p', published, 0, [0, 0, 1, 1], ['skipped']),
          ],
          tabuAreas: [skipped, original],
        },
      });
      expect(component.canDeleteTabuArea('skipped')).toBe(false);
      expect(component.canDeleteTabuArea('original')).toBe(false);
      expect(component.canDeleteTabuArea('new')).toBe(true);

      // The editor dropped and moved the protected area; it comes back unchanged.
      component.onAllTabuAreasChange([
        original,
        { id: 'new', path: [5, 5, 9, 5, 5, 9] },
      ]);
      expect(component.allTabuAreas()).toEqual([
        original,
        { id: 'new', path: [5, 5, 9, 5, 5, 9] },
        skipped,
      ]);
    });

    it('lets moderators delete original tabu areas', async () => {
      await render({
        lines: [line('a')],
        topoImage: { tabuAreas: [{ id: 'original', path: TRIANGLE }] },
      });
      expect(component.canDeleteTabuArea('original')).toBe(true);
    });
  });

  describe('saving', () => {
    it('reports when nothing changed', async () => {
      const a = line('a');
      await render({
        lines: [a],
        topoImage: { linePaths: [linePath('lp-a', a, 0)] },
      });
      component.saveAllLinePaths();
      expect(toasts()).toEqual(['LINE_PATH_NOTHING_TO_SAVE']);
      expect(linePathsService.syncLinePaths).not.toHaveBeenCalled();
    });

    it('syncs paths in order with their ids and returns to the image', async () => {
      const a = line('a');
      const b = line('b');
      await render({
        lines: [a, b],
        topoImage: { linePaths: [linePath('lp-a', a, 0)] },
      });
      component.onPathChange([3, 3, 4, 4]);
      component.saveAllLinePaths();
      expect(component.loadingState()).toBe(LoadingState.LOADING);
      const { linePaths } = synced();
      expect(
        linePaths.map((lp) => ({ id: lp.id, line: lp.line.id, path: lp.path })),
      ).toEqual([
        { id: 'lp-a', line: 'a', path: [0, 0, 10, 10] },
        { id: undefined, line: 'b', path: [3, 3, 4, 4] },
      ]);

      sync$.next([
        linePath('lp-a', a, 0),
        linePath('lp-b', b, 1, [3, 3, 4, 4]),
      ]);
      expect(toasts()).toEqual(['LINE_PATHS_SAVED']);
      expect(component.loadingState()).toBe(LoadingState.DEFAULT);
      expect(navigate).toHaveBeenCalledWith(
        ['/topo', 'crag', 'sector', 'area', 'topo-images'],
        { fragment: 'topo-1' },
      );
    });

    it('saves a new order of unchanged paths', async () => {
      const a = line('a');
      const b = line('b');
      await render({
        lines: [a, b],
        topoImage: {
          linePaths: [linePath('lp-a', a, 0), linePath('lp-b', b, 1)],
        },
      });
      component.moveDraft(1, -1);
      component.saveAllLinePaths();
      expect(synced().linePaths.map((lp) => lp.id)).toEqual(['lp-b', 'lp-a']);
    });

    it('drops a cleared path from the sync', async () => {
      const a = line('a');
      const b = line('b');
      await render({
        lines: [a, b],
        topoImage: {
          linePaths: [linePath('lp-a', a, 0), linePath('lp-b', b, 1)],
        },
        query: { line: 'a' },
      });
      component.onPathChange([]);
      component.saveAllLinePaths();
      expect(synced().linePaths.map((lp) => lp.id)).toEqual(['lp-b']);
    });

    it('refuses to save a single anchor outdoors', async () => {
      await render({ lines: [line('a')] });
      component.onPathChange([1, 1]);
      component.saveAllLinePaths();
      expect(toasts()).toEqual(['LINE_PATH_SINGLE_ANCHOR']);
      expect(linePathsService.syncLinePaths).not.toHaveBeenCalled();
    });

    it('keeps the drafts after a failed save', async () => {
      await render({ lines: [line('a')] });
      component.onPathChange([1, 1, 2, 2]);
      component.saveAllLinePaths();
      sync$.error(new Error('500'));
      expect(component.loadingState()).toBe(LoadingState.DEFAULT);
      expect(navigate).not.toHaveBeenCalled();
      expect(orderedIds()).toEqual(['a']);
    });
  });

  it('stops following the instance name when the editor is destroyed', async () => {
    await render();
    const title = TestBed.inject(Title);
    const renamed = (instanceName: string) => ({
      auth: { authResolved: true, user: null },
      device: initialDeviceState,
      instanceSettings: { ...initialInstanceSettingsState, instanceName },
    });

    store.setState(renamed('Renamed'));
    expect(title.getTitle()).toBe('manageLinePathsBrowserTitle - Renamed');

    fixture.destroy();
    title.setTitle('Next page');
    store.setState(renamed('Renamed again'));

    expect(title.getTitle()).toBe('Next page');
  });

  describe('when the editor data cannot be loaded', () => {
    let onUnhandledError: Mock;

    beforeEach(() => {
      // What RxJS reports here is what reaches the global error handler.
      onUnhandledError = vi.fn();
      config.onUnhandledError = onUnhandledError;
    });

    afterEach(() => {
      config.onUnhandledError = null;
    });

    function element(): HTMLElement {
      return fixture.nativeElement;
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

    function shown() {
      return {
        error: !!element().querySelector('[data-cy="load-error"]'),
        form: !!element().querySelector('form'),
        noLinesMessage: !!element().querySelector(
          '[hlmAlert]:not(lc-load-error *)',
        ),
      };
    }

    it('offers to try again in place of an editor without lines and image', async () => {
      await render({
        realTemplate: true,
        topoImageError: new HttpErrorResponse({ status: 500 }),
      });

      expect(shown()).toEqual({
        error: true,
        form: false,
        noLinesMessage: false,
      });
      expect(component.loadingState()).toBe(LoadingState.DEFAULT);
      expect(await reported()).toEqual([500]);

      await tryAgain();

      expect(shown()).toMatchObject({ error: true, form: false });
      expect(await reported()).toEqual([500, 500]);

      topoImagesService.getTopoImage.mockReturnValue(
        of(
          Object.assign(new TopoImage(), {
            id: 'topo-1',
            publicationStatus: 'published',
            linePaths: [],
            tabuAreas: [],
          }),
        ),
      );
      await tryAgain();

      expect(topoImagesService.getTopoImage).toHaveBeenCalledTimes(3);
      // The area of this test has no lines, so the editor says so.
      expect(shown()).toEqual({
        error: false,
        form: false,
        noLinesMessage: true,
      });
    });

    it('treats an ended session like any failed load, without reporting it', async () => {
      await render({
        realTemplate: true,
        topoImageError: new HttpErrorResponse({ status: 401 }),
      });

      expect(shown()).toMatchObject({ error: true, form: false });
      expect(await reported()).toEqual([]);
    });
  });
});
