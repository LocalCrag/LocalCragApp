import { HttpErrorResponse } from '@angular/common/http';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { TranslocoDirective, TranslocoTestingModule } from '@jsverse/transloco';
import { Observable, of, Subject, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { LineType } from '../../../enums/line-type';
import { MenuItemsService } from '../../../services/crud/menu-items.service';
import { RegionService } from '../../../services/crud/region.service';
import { ScalesService } from '../../../services/crud/scales.service';
import { StatisticsService } from '../../../services/crud/statistics.service';
import { UsersService } from '../../../services/crud/users.service';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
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

describe('CompletionComponent rendered', () => {
  let fixture: ComponentFixture<CompletionComponent>;
  let userRequests: Subject<unknown>[];
  let completionRequests: Subject<unknown>[];

  beforeEach(async () => {
    userRequests = [];
    completionRequests = [];
    // Only the states of the tab are under test, not its filters and bars.
    TestBed.overrideComponent(CompletionComponent, {
      set: {
        imports: [LoadErrorComponent, TranslocoDirective],
        schemas: [NO_ERRORS_SCHEMA],
      },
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
          useValue: {
            getUser: () => {
              const request = new Subject<unknown>();
              userRequests.push(request);
              return request;
            },
          },
        },
        {
          provide: MenuItemsService,
          useValue: {
            getCragMenuStructure: () => of([{ id: 'c1', sectors: [] }]),
          },
        },
        {
          provide: RegionService,
          useValue: {
            getRegionGrades: () => of({ [LineType.BOULDER]: { FB: {} } }),
          },
        },
        {
          provide: ScalesService,
          useValue: {
            getScale: () => of({ grades: [{ name: '8A', value: 22 }] }),
          },
        },
        {
          provide: StatisticsService,
          useValue: {
            getCompletion: () => {
              const request = new Subject<unknown>();
              completionRequests.push(request);
              return request;
            },
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(CompletionComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  function shown() {
    const element = fixture.nativeElement as HTMLElement;
    return {
      skeleton: !!element.querySelector('lc-list-skeleton'),
      error: !!element.querySelector('[data-cy="load-error"]'),
      empty: !!element.querySelector('[hlmAlert]:not([variant])'),
      content: !!element.querySelector('.progress-bar-wrapper'),
    };
  }

  function retry() {
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
  }

  const loading = {
    skeleton: true,
    error: false,
    empty: false,
    content: false,
  };
  const failed = { skeleton: false, error: true, empty: false, content: false };

  it('offers to try again when the user or the filters cannot be loaded', async () => {
    expect(shown()).toEqual(loading);

    userRequests[0].error(new HttpErrorResponse({ status: 500 }));
    await fixture.whenStable();

    expect(shown()).toEqual(failed);

    retry();
    await fixture.whenStable();

    expect(userRequests.length).toBe(2);
    expect(shown()).toEqual(loading);
  });

  it('offers to try again when the completion cannot be loaded', async () => {
    userRequests[0].next({ id: 'user-1' });
    userRequests[0].complete();
    await fixture.whenStable();
    expect(shown()).toEqual(loading);

    completionRequests[0].error(new HttpErrorResponse({ status: 500 }));
    await fixture.whenStable();

    expect(shown()).toEqual(failed);

    retry();
    await fixture.whenStable();

    expect(userRequests.length).toBe(1);
    expect(completionRequests.length).toBe(2);
    expect(shown()).toEqual(loading);

    completionRequests[1].next({
      crags: { c1: { totalLines: 2, ascents: 1 } },
      sectors: {},
      areas: {},
    });
    completionRequests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({
      skeleton: false,
      error: false,
      empty: false,
      content: true,
    });
  });
});
