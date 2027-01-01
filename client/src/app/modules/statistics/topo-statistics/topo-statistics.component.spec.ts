import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, ParamMap } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { BehaviorSubject, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { ObjectType } from '../../../models/object';
import { ThemeService } from '../../../services/core/theme.service';
import { AreasService } from '../../../services/crud/areas.service';
import { CragsService } from '../../../services/crud/crags.service';
import { RegionService } from '../../../services/crud/region.service';
import { ScalesService } from '../../../services/crud/scales.service';
import { SectorsService } from '../../../services/crud/sectors.service';
import { TopoStatisticsService } from '../../../services/crud/topo-statistics.service';
import { TopoStatisticsComponent } from './topo-statistics.component';

describe('TopoStatisticsComponent', () => {
  let fixture: ComponentFixture<TopoStatisticsComponent>;
  let component: TopoStatisticsComponent;
  let params: BehaviorSubject<ParamMap>;
  let get: Mock;

  const stats = {
    ratings: { count: 0, distribution: {} },
    heatmap: [],
  };

  beforeEach(() => {
    params = new BehaviorSubject(convertToParamMap({ 'crag-slug': 'crag-a' }));
    get = vi.fn();

    TestBed.configureTestingModule({
      imports: [TopoStatisticsComponent],
      providers: [
        provideMockStore({ initialState: { instanceSettings: {} } }),
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ objectType: ObjectType.Crag }),
            parent: { parent: { paramMap: params } },
          },
        },
        {
          provide: TranslocoService,
          useValue: {
            langChanges$: of('en'),
            translate: (key: string) => key,
            getActiveLang: () => 'en',
          },
        },
        { provide: ThemeService, useValue: { isDarkMode: signal(false) } },
        { provide: TopoStatisticsService, useValue: { get } },
        { provide: RegionService, useValue: {} },
        { provide: CragsService, useValue: { getCragGrades: () => of({}) } },
        { provide: SectorsService, useValue: {} },
        { provide: AreasService, useValue: {} },
        { provide: ScalesService, useValue: {} },
      ],
    });
    // Only the loading of the statistics is under test, not the charts.
    TestBed.overrideComponent(TopoStatisticsComponent, {
      set: { template: '', imports: [] },
    });
  });

  function render() {
    fixture = TestBed.createComponent(TopoStatisticsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('shows the error state when the statistics fail to load', () => {
    get.mockReturnValue(throwError(() => new Error('500')));

    render();

    expect(component.failed()).toBe(true);
    expect(component.loading()).toBe(false);
  });

  it('loads the statistics of the next spot after a failed request', () => {
    get.mockReturnValue(throwError(() => new Error('500')));
    render();
    get.mockReturnValue(of(stats));

    params.next(convertToParamMap({ 'crag-slug': 'crag-b' }));

    expect(get).toHaveBeenLastCalledWith('crag', 'crag-b');
    expect(component.failed()).toBe(false);
    expect(component.loading()).toBe(false);
    expect(component.stats()).toBe(stats);
  });

  it('drops the statistics of the spot shown before when the next request fails', () => {
    get.mockReturnValue(of(stats));
    render();
    get.mockReturnValue(throwError(() => new Error('500')));

    params.next(convertToParamMap({ 'crag-slug': 'crag-b' }));

    expect(component.failed()).toBe(true);
    expect(component.stats()).toBeNull();
  });
});
