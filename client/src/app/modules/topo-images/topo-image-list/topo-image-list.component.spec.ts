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
  let topoImagesService: { getTopoImages: Mock; deleteTopoImage: Mock };
  let linePathsService: { deleteLinePath: Mock };

  function state(gymMode = false) {
    return {
      auth: { authResolved: true, user: { id: 'me', moderator: true } },
      device: initialDeviceState,
      instanceSettings: { ...initialInstanceSettingsState, gymMode },
    };
  }

  async function render(
    options: { topoImages?: TopoImage[]; areaFails?: boolean } = {},
  ) {
    const area = Object.assign(new Area(), { id: 'area-id', slug: 'area' });
    topoImagesService = {
      getTopoImages: vi.fn(() => of(options.topoImages ?? [])),
      deleteTopoImage: vi.fn(() => of(null)),
    };
    linePathsService = { deleteLinePath: vi.fn(() => of(null)) };
    const paramMap = convertToParamMap({
      'crag-slug': 'crag',
      'sector-slug': 'sector',
      'area-slug': 'area',
    });
    await TestBed.configureTestingModule({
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
        {
          provide: AreasService,
          useValue: {
            getArea: vi.fn(() =>
              options.areaFails ? throwError(() => new Error('500')) : of(area),
            ),
          },
        },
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
    })
      // The rows draw topo images on a canvas; the decisions under test live
      // in the component class.
      .overrideTemplate(TopoImageListComponent, '')
      .compileComponents();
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
});
