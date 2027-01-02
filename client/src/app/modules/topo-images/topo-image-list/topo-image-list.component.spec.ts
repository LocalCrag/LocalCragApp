import { ApplicationInitStatus } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  NavigationEnd,
  provideRouter,
  Router,
  Scroll,
} from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockActions } from '@ngrx/effects/testing';
import { Action } from '@ngrx/store';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { Observable, of, Subject, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { LoadingState } from '../../../enums/loading-state';
import { Area } from '../../../models/area';
import { LinePath } from '../../../models/line-path';
import { TopoImage } from '../../../models/topo-image';
import { initialDeviceState } from '../../../ngrx/reducers/device.reducers';
import { initialInstanceSettingsState } from '../../../ngrx/reducers/instance-settings.reducers';
import { ArchiveService } from '../../../services/crud/archive.service';
import { AreasService } from '../../../services/crud/areas.service';
import { IsTodoService } from '../../../services/crud/is-todo.service';
import { LinePathsService } from '../../../services/crud/line-paths.service';
import { ScalesService } from '../../../services/crud/scales.service';
import { TicksService } from '../../../services/crud/ticks.service';
import { TodosService } from '../../../services/crud/todos.service';
import { TopoImagesService } from '../../../services/crud/topo-images.service';
import { TopoImageListComponent } from './topo-image-list.component';

function linePath(id: string): LinePath {
  return Object.assign(new LinePath(), { id });
}

function topoImage(id: string, linePaths: LinePath[] = []): TopoImage {
  return Object.assign(new TopoImage(), {
    id,
    orderIndex: 0,
    publicationStatus: 'published',
    linePaths,
  });
}

describe('TopoImageListComponent', () => {
  let fixture: ComponentFixture<TopoImageListComponent>;
  let component: TopoImageListComponent;
  let topoImagesService: {
    getTopoImages: Mock;
    getTopoImagesPaginated: Mock;
    deleteTopoImage: Mock;
  };
  let getArea: Mock;
  let linePathsService: { deleteLinePath: Mock };

  function state(gymMode = false) {
    return {
      auth: { authResolved: true, user: { id: 'me', moderator: true } },
      device: initialDeviceState,
      instanceSettings: { ...initialInstanceSettingsState, gymMode },
    };
  }

  async function render(
    options: {
      topoImages?: TopoImage[];
      areaFails?: boolean;
      /** Renders the real template. Most tests only need the class. */
      realTemplate?: boolean;
    } = {},
  ) {
    const area = Object.assign(new Area(), { id: 'area-id', slug: 'area' });
    topoImagesService = {
      getTopoImages: vi.fn(() => of(options.topoImages ?? [])),
      getTopoImagesPaginated: vi.fn(() => of({ items: [], hasNext: false })),
      deleteTopoImage: vi.fn(() => of(null)),
    };
    linePathsService = { deleteLinePath: vi.fn(() => of(null)) };
    const paramMap = convertToParamMap({
      'crag-slug': 'crag',
      'sector-slug': 'sector',
      'area-slug': 'area',
    });
    getArea = vi.fn(() =>
      options.areaFails ? throwError(() => new Error('500')) : of(area),
    );
    const testBed = TestBed.configureTestingModule({
      imports: [
        TopoImageListComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideRouter([]),
        provideMockStore({ initialState: state() }),
        provideMockActions(() => new Subject<Action>() as Observable<Action>),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { fragment: null },
            parent: {
              parent: { paramMap: of(paramMap), snapshot: { paramMap } },
            },
          },
        },
        { provide: TopoImagesService, useValue: topoImagesService },
        { provide: LinePathsService, useValue: linePathsService },
        { provide: AreasService, useValue: { getArea } },
        {
          provide: TicksService,
          useValue: { getTicks: () => of(new Set<string>()) },
        },
        {
          provide: IsTodoService,
          useValue: { getIsTodo: () => of(new Set<string>()) },
        },
        { provide: TodosService, useValue: {} },
        { provide: ArchiveService, useValue: {} },
        { provide: ScalesService, useValue: {} },
        { provide: HlmDialogService, useValue: { open: vi.fn() } },
      ],
    });
    if (!options.realTemplate) {
      // The rows draw topo images on a canvas; the decisions under test live
      // in the component class.
      testBed.overrideTemplate(TopoImageListComponent, '');
    }
    await testBed.compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(TopoImageListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('loads the topo images of the area', async () => {
    const image = topoImage('a');

    await render({ topoImages: [image] });

    expect(topoImagesService.getTopoImages).toHaveBeenCalledWith('area');
    expect(component.topoImages()).toEqual([image]);
    expect(component.loading).toBe(LoadingState.DEFAULT);
  });

  it('leaves the loading state when the topo images cannot be loaded', async () => {
    await render({ areaFails: true });

    expect(component.loading).toBe(LoadingState.DEFAULT);
  });

  it('makes a topo image usable again when deleting it fails', async () => {
    const image = topoImage('a');
    await render({ topoImages: [image] });
    topoImagesService.deleteTopoImage.mockReturnValue(
      throwError(() => new Error('500')),
    );

    component.deleteTopoImage(image);

    expect(image.loadingState).toBe(LoadingState.DEFAULT);
    expect(component.topoImages()).toEqual([image]);
  });

  it('makes a line path usable again when deleting it fails', async () => {
    const path = linePath('path');
    const image = topoImage('a', [path]);
    await render({ topoImages: [image] });
    linePathsService.deleteLinePath.mockReturnValue(
      throwError(() => new Error('500')),
    );

    component.deleteLinePath(path, image);

    expect(path.loadingState).toBe(LoadingState.DEFAULT);
    expect(image.linePaths).toEqual([path]);
  });

  it('stops following scroll events and instance settings when it is destroyed', async () => {
    await render();
    const store = TestBed.inject(MockStore);
    const routerEvents = TestBed.inject(Router).events as Subject<unknown>;
    const restore = vi
      .spyOn(component, 'restoreScrollPosition')
      .mockImplementation(() => {});
    const scroll = () =>
      routerEvents.next(
        new Scroll(new NavigationEnd(1, '/', '/'), [0, 50], null),
      );

    scroll();
    store.setState(state(true));
    expect(restore).toHaveBeenCalledTimes(1);
    expect(component.gymMode).toBe(true);

    fixture.destroy();
    scroll();
    store.setState(state(false));

    expect(restore).toHaveBeenCalledTimes(1);
    expect(component.gymMode).toBe(true);
  });

  describe('when the topo images cannot be loaded', () => {
    function element(): HTMLElement {
      return fixture.nativeElement;
    }

    function shown() {
      return {
        error: !!element().querySelector('[data-cy="load-error"]'),
        skeleton: !!element().querySelector('lc-topo-image-list-skeleton'),
        emptyMessage: !!element().querySelector(
          '[hlmAlert]:not(lc-load-error *)',
        ),
        loadMore: !!element().querySelector('button[lcInfiniteScroll]'),
      };
    }

    async function tryAgain() {
      element()
        .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
        .click();
      await fixture.whenStable();
    }

    const failed = {
      error: true,
      skeleton: false,
      emptyMessage: false,
      loadMore: false,
    };

    it('offers to try again instead of saying that there are no topo images', async () => {
      await render({ areaFails: true, realTemplate: true });

      expect(shown()).toEqual(failed);

      const area = new Subject<Area>();
      getArea.mockReturnValue(area);
      await tryAgain();

      expect(getArea).toHaveBeenCalledTimes(2);
      expect(shown()).toEqual({ ...failed, error: false, skeleton: true });

      area.error(new Error('500'));
      await fixture.whenStable();

      expect(shown()).toEqual(failed);

      getArea.mockReturnValue(
        of(Object.assign(new Area(), { id: 'area-id', slug: 'area' })),
      );
      await tryAgain();

      expect(topoImagesService.getTopoImages).toHaveBeenCalledTimes(1);
      expect(shown()).toEqual({ ...failed, error: false, emptyMessage: true });
    });

    it('offers to try again when the first page of the archive cannot be loaded', async () => {
      await render({ realTemplate: true });
      topoImagesService.getTopoImagesPaginated.mockReturnValue(
        throwError(() => new Error('500')),
      );

      component.toggleArchive();
      await fixture.whenStable();

      expect(shown()).toEqual(failed);

      topoImagesService.getTopoImagesPaginated.mockReturnValue(
        of({ items: [], hasNext: false }),
      );
      await tryAgain();

      expect(topoImagesService.getTopoImagesPaginated).toHaveBeenCalledTimes(2);
      expect(shown()).toEqual({ ...failed, error: false, emptyMessage: true });
    });

    it('drops the archived topo images when the live wall cannot be loaded after leaving the archive', async () => {
      await render();
      topoImagesService.getTopoImagesPaginated.mockReturnValue(
        of({ items: [topoImage('archived')], hasNext: false }),
      );
      component.toggleArchive();
      expect(component.topoImages().map((image) => image.id)).toEqual([
        'archived',
      ]);
      getArea.mockReturnValue(throwError(() => new Error('500')));

      component.toggleArchive();

      expect(component.topoImages()).toEqual([]);
      expect(component.firstPageFailed).toBe(true);
    });

    it('drops the topo images of the previous area when the next area cannot be loaded', async () => {
      await render({ topoImages: [topoImage('a')] });
      getArea.mockReturnValue(throwError(() => new Error('500')));

      component.areaSlug = 'other-area';
      component.refreshData();

      expect(component.topoImages()).toEqual([]);
      expect(component.firstPageFailed).toBe(true);
    });

    it('keeps the topo images on screen when a later reload fails', async () => {
      await render({ topoImages: [topoImage('a')] });
      getArea.mockReturnValue(throwError(() => new Error('500')));

      component.refreshData();

      expect(component.firstPageFailed).toBe(false);
      expect(component.topoImages().length).toBe(1);
    });
  });
});
