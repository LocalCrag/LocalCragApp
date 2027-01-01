import { TestBed } from '@angular/core/testing';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { Actions } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import { EMPTY, Observable, of, Subject, throwError } from 'rxjs';
import { LoadingState } from '../../../enums/loading-state';
import { Crag } from '../../../models/crag';
import { LanguageService } from '../../../services/core/language.service';
import { PageTitleService } from '../../../services/core/page-title.service';
import { MenuItemsService } from '../../../services/crud/menu-items.service';
import { RegionService } from '../../../services/crud/region.service';
import { ScalesService } from '../../../services/crud/scales.service';
import { TodosService } from '../../../services/crud/todos.service';
import { TodoListComponent } from './todo-list.component';

class EmptyTranslocoLoader implements TranslocoLoader {
  getTranslation() {
    return of({});
  }
}

describe('TodoListComponent', () => {
  let getTodos: ReturnType<typeof vi.fn>;

  const crags = [
    {
      id: 'crag-1',
      name: 'Crag 1',
      sectors: [
        {
          id: 'sector-1',
          name: 'Sector 1',
          areas: [{ id: 'area-1', name: 'Area 1' }],
        },
      ],
    },
    {
      id: 'crag-2',
      name: 'Crag 2',
      sectors: [
        {
          id: 'sector-2',
          name: 'Sector 2',
          areas: [{ id: 'area-2', name: 'Area 2' }],
        },
      ],
    },
  ] as unknown as Crag[];

  async function setup(
    options: {
      regionGradesAnswer?: (regionGrades: Subject<object>) => void;
      getScale?: () => Observable<unknown>;
    } = {},
  ) {
    getTodos = vi.fn().mockReturnValue(of({ items: [], hasNext: false }));
    // Answers after ngOnInit has run, as the HTTP request does.
    const regionGrades = new Subject<object>();
    const answer =
      options.regionGradesAnswer ??
      ((subject) => {
        subject.next({});
        subject.complete();
      });

    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [TodoListComponent],
      providers: [
        provideTransloco({
          config: {
            availableLangs: ['en'],
            defaultLang: 'en',
            prodMode: true,
          },
          loader: EmptyTranslocoLoader,
        }),
        {
          provide: Store,
          useValue: { select: () => EMPTY, dispatch: vi.fn() },
        },
        { provide: Actions, useValue: EMPTY },
        { provide: LanguageService, useValue: { renderedLanguage$: EMPTY } },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
        {
          provide: MenuItemsService,
          useValue: { getCragMenuStructure: () => of(crags) },
        },
        {
          provide: RegionService,
          useValue: { getRegionGrades: () => regionGrades },
        },
        {
          provide: ScalesService,
          useValue: { getScale: options.getScale ?? (() => EMPTY) },
        },
        { provide: TodosService, useValue: { getTodos } },
      ],
    }).compileComponents();

    // The template is not rendered: the filter logic under test lives in the
    // component class. The calls below are the ones the selects make.
    const component =
      TestBed.createComponent(TodoListComponent).componentInstance;
    component.ngOnInit();
    answer(regionGrades);
    return component;
  }

  function selectCrag(component: TodoListComponent, index: number) {
    component.cragFilterKey = component.cragFilterOptions()[index];
    component.buildSectorFilterOptions();
    component.loadFirstPage();
  }

  function selectSector(component: TodoListComponent, index: number) {
    component.sectorFilterKey = component.sectorFilterOptions()[index];
    component.buildAreaFilterOptions();
    component.loadFirstPage();
  }

  function selectArea(component: TodoListComponent, index: number) {
    component.areaFilterKey = component.areaFilterOptions()[index];
    component.loadFirstPage();
  }

  function lastParams() {
    return getTodos.mock.calls.at(-1)[0];
  }

  describe('location filters', () => {
    it('drops the area filter when another crag is selected', async () => {
      const component = await setup();
      selectCrag(component, 1);
      selectSector(component, 1);
      selectArea(component, 1);
      expect(lastParams()).toMatchObject({
        crag_id: 'crag-1',
        sector_id: 'sector-1',
        area_id: 'area-1',
      });

      selectCrag(component, 2);

      expect(lastParams().crag_id).toBe('crag-2');
      expect(lastParams().sector_id).toBeUndefined();
      expect(lastParams().area_id).toBeUndefined();
      expect(component.areaFilterOptions()).toBeNull();
    });

    it('drops the sector and area filters when "all crags" is selected', async () => {
      const component = await setup();
      selectCrag(component, 1);
      selectSector(component, 1);
      selectArea(component, 1);

      selectCrag(component, 0);

      expect(lastParams().crag_id).toBeUndefined();
      expect(lastParams().sector_id).toBeUndefined();
      expect(lastParams().area_id).toBeUndefined();
      expect(component.sectorFilterOptions()).toBeNull();
      expect(component.areaFilterOptions()).toBeNull();
    });
  });

  describe('failed filter requests', () => {
    it('lists the todos without the scale filter when the region grades fail', async () => {
      const component = await setup({
        regionGradesAnswer: (regionGrades) =>
          regionGrades.error(new Error('offline')),
      });

      expect(getTodos).toHaveBeenCalledTimes(1);
      expect(lastParams().line_type).toBeUndefined();
      expect(component.loading).toBe(LoadingState.DEFAULT);
    });

    it('lists the todos without grade bounds when the scale fails', async () => {
      const component = await setup({
        regionGradesAnswer: (regionGrades) => {
          regionGrades.next({ BOULDER: { FB: { 10: 1 } } });
          regionGrades.complete();
        },
        getScale: () => throwError(() => new Error('offline')),
      });

      expect(getTodos).toHaveBeenCalledTimes(1);
      expect(lastParams().grade_scale).toBe('FB');
      expect(lastParams().max_grade).toBeUndefined();
      expect(component.loading).toBe(LoadingState.DEFAULT);
    });
  });
});
