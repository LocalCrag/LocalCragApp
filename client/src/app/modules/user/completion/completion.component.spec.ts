import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { Store } from '@ngrx/store';
import { of } from 'rxjs';
import { LineType } from '../../../enums/line-type';
import { MenuItemsService } from '../../../services/crud/menu-items.service';
import { RegionService } from '../../../services/crud/region.service';
import { ScalesService } from '../../../services/crud/scales.service';
import { StatisticsService } from '../../../services/crud/statistics.service';
import { UsersService } from '../../../services/crud/users.service';
import { CompletionComponent } from './completion.component';

class EmptyTranslocoLoader implements TranslocoLoader {
  getTranslation() {
    return of({});
  }
}

describe('CompletionComponent filters', () => {
  let getCompletion: ReturnType<typeof vi.fn>;

  beforeAll(() => {
    class ResizeObserverMock {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  async function setup(grades: Record<string, Record<string, object>>) {
    getCompletion = vi
      .fn()
      .mockReturnValue(of({ crags: {}, sectors: {}, areas: {} }));

    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [CompletionComponent],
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
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              parent: { parent: { paramMap: new Map([['user-slug', 'u']]) } },
            },
          },
        },
        { provide: Store, useValue: { select: () => of(false) } },
        {
          provide: UsersService,
          useValue: { getUser: () => of({ id: 'user-1' }) },
        },
        {
          provide: MenuItemsService,
          useValue: { getCragMenuStructure: () => of([]) },
        },
        {
          provide: RegionService,
          useValue: { getRegionGrades: () => of(grades) },
        },
        {
          provide: ScalesService,
          useValue: {
            gradeNameByValue: () => of('8A'),
            getScale: () =>
              of({
                grades: [
                  { name: '1', value: 1 },
                  { name: '8A', value: 22 },
                ],
                gradeBrackets: {
                  barChartBrackets: [],
                  stackedChartBrackets: [],
                },
              }),
          },
        },
        {
          provide: StatisticsService,
          useValue: { getCompletion },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(CompletionComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  function filterElements(fixture: ComponentFixture<CompletionComponent>) {
    const el: HTMLElement = fixture.nativeElement;
    return {
      scaleSelect: el.querySelector('hlm-select'),
      slider: el.querySelector('lc-grade-range-slider'),
      includeClosed: el.querySelector('hlm-checkbox'),
    };
  }

  it('shows the scale select and the closed checkbox when several scales exist', async () => {
    const fixture = await setup({
      [LineType.BOULDER]: { FB: { 10: 2 } },
      [LineType.SPORT]: { UIAA: { 10: 1 } },
    });

    expect(fixture.componentInstance.scaleKey.value).toBeUndefined();
    const filters = filterElements(fixture);
    expect(filters.scaleSelect).toBeTruthy();
    expect(filters.includeClosed).toBeTruthy();
    // The grade slider needs one scale, so it stays hidden for "ALL".
    expect(filters.slider).toBeNull();
  });

  it('shows the slider without a scale select when there is one scale', async () => {
    const fixture = await setup({
      [LineType.BOULDER]: { FB: { 10: 2 } },
    });

    const filters = filterElements(fixture);
    expect(filters.scaleSelect).toBeNull();
    expect(filters.slider).toBeTruthy();
    expect(filters.includeClosed).toBeTruthy();
  });

  it('shows no filters when the region has no lines', async () => {
    const fixture = await setup({});

    const filters = filterElements(fixture);
    expect(filters.scaleSelect).toBeNull();
    expect(filters.slider).toBeNull();
    expect(filters.includeClosed).toBeNull();
  });

  it('drops the grade range of the previous scale when "ALL" is selected', async () => {
    const fixture = await setup({
      [LineType.BOULDER]: { FB: { 10: 2 } },
      [LineType.SPORT]: { UIAA: { 10: 1 } },
    });
    const component = fixture.componentInstance;

    component.scaleKey = component.availableScales()[1];
    component.selectScale();
    component.gradeFilterRange = [5, 10];
    component.loadCompletion();
    expect(getCompletion).toHaveBeenLastCalledWith(
      expect.objectContaining({
        line_type: LineType.BOULDER,
        grade_scale: 'FB',
        min_grade: 5,
        max_grade: 10,
      }),
    );

    component.scaleKey = component.availableScales()[0];
    component.selectScale();
    expect(getCompletion).toHaveBeenLastCalledWith({ user_id: 'user-1' });
  });
});
