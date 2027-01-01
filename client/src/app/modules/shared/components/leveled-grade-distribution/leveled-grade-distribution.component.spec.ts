import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { Observable, of, throwError } from 'rxjs';
import { LineType } from '../../../../enums/line-type';
import { GradeDistribution } from '../../../../models/scale';
import { ScalesService } from '../../../../services/crud/scales.service';
import { LeveledGradeDistributionComponent } from './leveled-grade-distribution.component';

describe('LeveledGradeDistributionComponent', () => {
  const scale = {
    grades: [
      { name: '5A', value: 10 },
      { name: '6A', value: 20 },
      { name: '7A', value: 30 },
    ],
    gradeBrackets: { showDiagrams: true, stackedChartBrackets: [10, 20, 30] },
  };

  function create(
    gradeDistribution: GradeDistribution | null,
    getScale: () => Observable<unknown> = () => of(scale),
  ) {
    TestBed.configureTestingModule({
      imports: [LeveledGradeDistributionComponent],
      providers: [
        {
          provide: ScalesService,
          useValue: {
            getScale,
            gradeNameByValueMap: () => of({ 10: '5A', 20: '6A', 30: '7A' }),
          },
        },
        {
          provide: TranslocoService,
          useValue: { translate: (key: string) => key },
        },
        { provide: Router, useValue: {} },
      ],
    }).overrideComponent(LeveledGradeDistributionComponent, {
      set: { template: '', imports: [] },
    });
    const fixture = TestBed.createComponent(LeveledGradeDistributionComponent);
    fixture.componentRef.setInput('gradeDistribution', gradeDistribution);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  it('builds the chart from the distribution it is given', () => {
    const component = create({
      [LineType.BOULDER]: { FB: { 10: 2, 30: 1, [-1]: 4, 0: 3 } },
      [LineType.SPORT]: {},
      [LineType.TRAD]: {},
    });

    expect(component.gradeDistributionEmpty()).toBe(false);
    const [data] = component.stackChartData();
    expect(data.gradeScale).toBe('FB');
    expect(data.total).toBe(10);
    expect(data.projects).toBe(4);
    expect(data.ungraded).toBe(3);
    expect(data.meterValues.map((meter) => meter.value)).toEqual([2, 1]);
  });

  it('shows nothing instead of a skeleton when the distribution is missing', () => {
    const component = create(null);

    expect(component.gradeDistributionEmpty()).toBe(false);
    expect(component.stackChartData()).toBeNull();
  });

  it('drops the skeleton when the scale cannot be loaded', () => {
    const component = create(
      {
        [LineType.BOULDER]: { FB: { 10: 2 } },
        [LineType.SPORT]: {},
        [LineType.TRAD]: {},
      },
      () => throwError(() => new Error('failed')),
    );

    expect(component.gradeDistributionEmpty()).toBe(false);
    expect(component.stackChartData()).toBeNull();
  });
});
