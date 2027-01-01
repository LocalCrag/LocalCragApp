import { ApplicationInitStatus, NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { TranslocoService, TranslocoTestingModule } from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { NEVER, Subject } from 'rxjs';
import { UserStatisticsModel } from '../../../models/user-statistics';
import {
  selectBarChartColor,
  selectDarkBarChartColor,
  selectGymMode,
} from '../../../ngrx/selectors/instance-settings.selectors';
import { TranslateSpecialGradesService } from '../../../services/core/translate-special-grades.service';
import { ThemeService } from '../../../services/core/theme.service';
import { ScalesService } from '../../../services/crud/scales.service';
import { UsersService } from '../../../services/crud/users.service';
import { GradeDistributionBarChartComponent } from '../../shared/components/grade-distribution-bar-chart/grade-distribution-bar-chart.component';
import { AscentsPerYearChartComponent } from '../ascents-per-year-chart/ascents-per-year-chart.component';
import { CompletionComponent } from '../completion/completion.component';
import { SessionPointsChartComponent } from '../session-points-chart/session-points-chart.component';
import { UserChartsComponent } from './user-charts.component';

describe('UserChartsComponent', () => {
  const isDarkMode = signal(false);

  beforeEach(() => {
    isDarkMode.set(false);
    TestBed.configureTestingModule({
      imports: [UserChartsComponent],
      providers: [
        provideMockStore(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              parent: {
                parent: { paramMap: convertToParamMap({ 'user-slug': 'u' }) },
              },
            },
          },
        },
        {
          provide: UsersService,
          useValue: {
            getUserGrades: () => NEVER,
            getUserStatistics: () => NEVER,
          },
        },
        { provide: ThemeService, useValue: { isDarkMode } },
        { provide: TranslocoService, useValue: {} },
        { provide: ScalesService, useValue: {} },
        { provide: TranslateSpecialGradesService, useValue: {} },
      ],
    }).overrideComponent(UserChartsComponent, {
      set: { template: '', imports: [] },
    });
    const store = TestBed.inject(MockStore);
    store.overrideSelector(selectBarChartColor, '#111111');
    store.overrideSelector(selectDarkBarChartColor, '#eeeeee');
  });

  it('follows a theme switch with the bar chart colour', () => {
    const fixture = TestBed.createComponent(UserChartsComponent);

    expect(() => fixture.detectChanges()).not.toThrow();
    TestBed.tick();
    expect(fixture.componentInstance.barChartColor()).toBe('#111111');

    isDarkMode.set(true);
    TestBed.tick();
    expect(fixture.componentInstance.barChartColor()).toBe('#eeeeee');
  });
});

describe('UserChartsComponent rendered', () => {
  let fixture: ComponentFixture<UserChartsComponent>;
  let requests: Subject<unknown>[];

  beforeEach(async () => {
    requests = [];
    await TestBed.configureTestingModule({
      imports: [
        UserChartsComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({
          selectors: [
            { selector: selectBarChartColor, value: '#111111' },
            { selector: selectDarkBarChartColor, value: '#eeeeee' },
            { selector: selectGymMode, value: false },
          ],
        }),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              parent: {
                parent: { paramMap: convertToParamMap({ 'user-slug': 'u' }) },
              },
            },
          },
        },
        {
          provide: UsersService,
          useValue: {
            getUserGrades: () => NEVER,
            getUserStatistics: () => {
              const request = new Subject<unknown>();
              requests.push(request);
              return request;
            },
          },
        },
        { provide: ThemeService, useValue: { isDarkMode: signal(false) } },
        { provide: ScalesService, useValue: {} },
        { provide: TranslateSpecialGradesService, useValue: {} },
      ],
    })
      // The charts are not under test and need a real canvas.
      .overrideComponent(UserChartsComponent, {
        remove: {
          imports: [
            GradeDistributionBarChartComponent,
            AscentsPerYearChartComponent,
            SessionPointsChartComponent,
            CompletionComponent,
          ],
        },
        add: { schemas: [NO_ERRORS_SCHEMA] },
      })
      .compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(UserChartsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function shown(): { skeleton: boolean; error: boolean; content: boolean } {
    return {
      skeleton: !!element().querySelector('[hlmSkeleton]'),
      error: !!element().querySelector('lc-load-error'),
      content: !!element().querySelector('.stat-value'),
    };
  }

  it('should offer to try again when the statistics cannot be loaded', async () => {
    expect(shown()).toEqual({ skeleton: true, error: false, content: false });

    requests[0].error(new Error('server error'));
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: false, error: true, content: false });

    element().querySelector<HTMLButtonElement>('lc-load-error button').click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual({ skeleton: true, error: false, content: false });

    requests[1].next(UserStatisticsModel.deserialize({}));
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: false, error: false, content: true });
  });
});
