import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { NEVER } from 'rxjs';
import {
  selectBarChartColor,
  selectDarkBarChartColor,
} from '../../../ngrx/selectors/instance-settings.selectors';
import { TranslateSpecialGradesService } from '../../../services/core/translate-special-grades.service';
import { ThemeService } from '../../../services/core/theme.service';
import { ScalesService } from '../../../services/crud/scales.service';
import { UsersService } from '../../../services/crud/users.service';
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
