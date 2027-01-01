import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { Store } from '@ngrx/store';
import { of } from 'rxjs';
import { LineType } from '../../../../enums/line-type';
import { GradeDistribution, Scale } from '../../../../models/scale';
import { ThemeService } from '../../../../services/core/theme.service';
import { ScalesService } from '../../../../services/crud/scales.service';
import { MOBILE_BREAKPOINT } from '../../../../utility/misc/breakpoints';
import { GradeDistributionBarChartComponent } from './grade-distribution-bar-chart.component';

class EmptyTranslocoLoader implements TranslocoLoader {
  getTranslation() {
    return of({});
  }
}

describe('GradeDistributionBarChartComponent', () => {
  const originalInnerWidth = window.innerWidth;
  let cachedScale: Scale;

  function setWindowWidth(width: number) {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: width,
    });
  }

  beforeEach(async () => {
    // Stands in for the scale object the ScalesService keeps in its cache.
    cachedScale = {
      lineType: LineType.BOULDER,
      name: 'FB',
      type: LineType.BOULDER,
      grades: [
        { name: 'CLOSED_PROJECT', value: -2 },
        { name: 'UNGRADED', value: 0 },
        { name: '5', value: 5 },
        { name: '6A', value: 10 },
        { name: '7A', value: 16 },
        { name: '8A', value: 22 },
        { name: '9A', value: 29 },
      ],
      gradeBrackets: {
        showDiagrams: true,
        stackedChartBrackets: [],
        barChartBrackets: [
          { name: '5', value: 5 },
          { name: '6A', value: 10 },
          { name: '7A', value: 16 },
          { name: '8A', value: 22 },
        ],
      },
    } as unknown as Scale;

    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [GradeDistributionBarChartComponent],
      providers: [
        provideTransloco({
          config: {
            availableLangs: ['en'],
            defaultLang: 'en',
            prodMode: true,
          },
          loader: EmptyTranslocoLoader,
        }),
        { provide: Store, useValue: { select: () => of(null) } },
        { provide: ThemeService, useValue: { isDarkMode: signal(false) } },
        {
          provide: ScalesService,
          useValue: { getScale: () => of(cachedScale) },
        },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    setWindowWidth(originalInnerWidth);
  });

  function buildChart() {
    // The template is not rendered, so no Chart.js canvas is needed.
    const component = TestBed.createComponent(
      GradeDistributionBarChartComponent,
    ).componentInstance;
    component.ngOnInit();
    component.gradeDistribution = {
      [LineType.BOULDER]: { FB: { 5: 1, 22: 2, 29: 3 } },
    } as unknown as GradeDistribution;
    component.buildData();
    return component;
  }

  it('leaves the cached scale untouched when it draws the condensed chart', () => {
    setWindowWidth(MOBILE_BREAKPOINT);
    const bracketsBefore = structuredClone(
      cachedScale.gradeBrackets.barChartBrackets,
    );
    const gradesBefore = structuredClone(cachedScale.grades);

    const component = buildChart();

    expect(cachedScale.gradeBrackets.barChartBrackets).toEqual(bracketsBefore);
    expect(cachedScale.grades).toEqual(gradesBefore);
    // The last bracket still collects everything up to the hardest grade.
    const chart = component.chartData()[0];
    expect(chart.data.labels).toEqual(['5', '6A', '7A', '8A']);
    expect(chart.data.datasets[0].data).toEqual([1, 0, 0, 5]);
  });

  it('leaves the cached scale untouched when it draws the full chart', () => {
    setWindowWidth(MOBILE_BREAKPOINT + 1);
    const gradesBefore = structuredClone(cachedScale.grades);

    const component = buildChart();

    expect(cachedScale.grades).toEqual(gradesBefore);
    const chart = component.chartData()[0];
    expect(chart.data.labels).toEqual(['5', '6A', '7A', '8A', '9A']);
    expect(chart.data.datasets[0].data).toEqual([1, 0, 0, 2, 3]);
  });
});
