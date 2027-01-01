import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { Observable, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { LineType } from '../../../enums/line-type';
import { MenuItemsService } from '../../../services/crud/menu-items.service';
import { RegionService } from '../../../services/crud/region.service';
import { ScalesService } from '../../../services/crud/scales.service';
import { StatisticsService } from '../../../services/crud/statistics.service';
import { UsersService } from '../../../services/crud/users.service';
import { CompletionComponent } from './completion.component';

describe('CompletionComponent loading', () => {
  let getCompletion: Mock;

  async function render(
    grades: Record<string, Record<string, object>>,
    gradesRequest: Observable<unknown> = of(grades),
  ) {
    getCompletion = vi.fn(() => of({ crags: {}, sectors: {}, areas: {} }));
    // The requests are under test, not the filters and bars of the template.
    TestBed.overrideComponent(CompletionComponent, {
      set: { template: '', imports: [] },
    });
    await TestBed.configureTestingModule({
      imports: [
        CompletionComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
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
          useValue: { getUser: () => of({ id: 'user-1' }) },
        },
        {
          provide: MenuItemsService,
          useValue: { getCragMenuStructure: () => of([]) },
        },
        {
          provide: RegionService,
          useValue: { getRegionGrades: () => gradesRequest },
        },
        {
          provide: ScalesService,
          useValue: {
            getScale: () => of({ grades: [{ name: '8A', value: 22 }] }),
          },
        },
        { provide: StatisticsService, useValue: { getCompletion } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(CompletionComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('requests the completion once on load with a single scale', async () => {
    await render({ [LineType.BOULDER]: { FB: { 10: 2 } } });

    expect(getCompletion).toHaveBeenCalledTimes(1);
  });

  it('requests the completion once on load with several scales', async () => {
    await render({
      [LineType.BOULDER]: { FB: { 10: 2 } },
      [LineType.SPORT]: { UIAA: { 10: 1 } },
    });

    expect(getCompletion).toHaveBeenCalledTimes(1);
  });

  it('requests the completion once more when the closed filter changes', async () => {
    const fixture = await render({ [LineType.BOULDER]: { FB: { 10: 2 } } });

    fixture.componentInstance.includeClosed = true;
    fixture.componentInstance.onIncludeClosedChange();

    expect(getCompletion).toHaveBeenCalledTimes(2);
    expect(getCompletion).toHaveBeenLastCalledWith(
      expect.objectContaining({ include_closed: '1' }),
    );
  });

  it('stops the skeleton when the filters cannot be loaded', async () => {
    const fixture = await render(
      {},
      throwError(() => new Error('grades failed')),
    );

    expect(fixture.componentInstance.loading()).toBe(false);
    expect(getCompletion).not.toHaveBeenCalled();
  });
});
