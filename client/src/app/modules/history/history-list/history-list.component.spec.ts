import { TestBed, ComponentFixture } from '@angular/core/testing';
import { TranslocoTestingModule, TranslocoDirective } from '@jsverse/transloco';
import { of, throwError, config, Subject } from 'rxjs';
import { LoadingState } from '../../../enums/loading-state';
import { HistoryItemType } from '../../../enums/history-item-type';
import { HistoryItem } from '../../../models/history-item';
import { ObjectType } from '../../../models/object';
import { PageTitleService } from '../../../services/core/page-title.service';
import { TranslateSpecialGradesService } from '../../../services/core/translate-special-grades.service';
import { HistoryService } from '../../../services/crud/history.service';
import { ScalesService } from '../../../services/crud/scales.service';
import { HistoryListComponent } from './history-list.component';
import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationInitStatus, NO_ERRORS_SCHEMA } from '@angular/core';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { AsyncPipe } from '@angular/common';
import { DatePipe } from '../../shared/pipes/date.pipe';
import type { Mock } from 'vitest';

describe('HistoryListComponent', () => {
  let component: HistoryListComponent;

  function gradeUpdate(oldValue: number, newValue: number): HistoryItem {
    const item = new HistoryItem();
    item.type = HistoryItemType.UPDATED;
    item.objectType = ObjectType.Line;
    item.oldValue = String(oldValue);
    item.newValue = String(newValue);
    return item;
  }

  beforeEach(async () => {
    // The icon and colour logic is under test, not the template.
    TestBed.overrideComponent(HistoryListComponent, {
      set: { template: '', imports: [] },
    });
    await TestBed.configureTestingModule({
      imports: [
        HistoryListComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        { provide: HistoryService, useValue: {} },
        { provide: ScalesService, useValue: {} },
        { provide: TranslateSpecialGradesService, useValue: {} },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
      ],
    }).compileComponents();
    component = TestBed.createComponent(HistoryListComponent).componentInstance;
  });

  it('marks a higher grade as upgrade and a lower grade as downgrade', () => {
    const up = gradeUpdate(10, 12);
    expect(component.isUpgrade(up)).toBe(true);
    expect(component.getIcon(up)).toBe('lucideChevronsUp');

    const down = gradeUpdate(12, 10);
    expect(component.isDowngrade(down)).toBe(true);
    expect(component.getIcon(down)).toBe('lucideChevronsDown');
  });

  it.each([-1, -2])(
    'shows a project (value %i) getting its first grade as neutral',
    (projectValue) => {
      const firstGrade = gradeUpdate(projectValue, 12);

      expect(component.isUpgrade(firstGrade)).toBe(false);
      expect(component.isDowngrade(firstGrade)).toBe(false);
      expect(component.getIcon(firstGrade)).toBe('lucideSettings');
    },
  );

  it('shows a graded line becoming a project as neutral', () => {
    const toProject = gradeUpdate(12, -1);

    expect(component.isUpgrade(toProject)).toBe(false);
    expect(component.isDowngrade(toProject)).toBe(false);
    expect(component.getIcon(toProject)).toBe('lucideSettings');
  });

  it.each([
    ['an ungraded line getting its first grade', 0, 12],
    ['a graded line becoming ungraded', 12, 0],
    ['a project becoming ungraded', -1, 0],
    ['an ungraded line becoming a project', 0, -2],
  ])('shows %s as neutral', (_label, oldValue, newValue) => {
    const change = gradeUpdate(oldValue, newValue);

    expect(component.isUpgrade(change)).toBe(false);
    expect(component.isDowngrade(change)).toBe(false);
    expect(component.getIcon(change)).toBe('lucideSettings');
  });

  it('leaves the loading state and loads the page again after a failed request', () => {
    const historyService = TestBed.inject(HistoryService) as unknown as {
      getHistory: ReturnType<typeof vi.fn>;
    };
    historyService.getHistory = vi.fn(() => throwError(() => new Error('500')));

    component.loadFirstPage();

    expect(component.loading).toBe(LoadingState.DEFAULT);

    historyService.getHistory = vi.fn(() =>
      of({ items: [gradeUpdate(10, 12)], hasNext: false }),
    );
    component.loadNextPage();

    expect(historyService.getHistory).toHaveBeenCalledWith(
      expect.objectContaining({ page: 1 }),
    );
    expect(component.historyItems()).toHaveLength(1);
  });
});

describe('HistoryListComponent rendered', () => {
  let fixture: ComponentFixture<HistoryListComponent>;
  let requests: Subject<unknown>[];
  let onUnhandledError: Mock;

  /** A request that the test answers later. */
  function request(): Subject<unknown> {
    const subject = new Subject<unknown>();
    requests.push(subject);
    return subject;
  }

  beforeEach(async () => {
    requests = [];
    onUnhandledError = vi.fn();
    config.onUnhandledError = onUnhandledError;
    await TestBed.configureTestingModule({
      imports: [
        HistoryListComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        { provide: HistoryService, useValue: { getHistory: () => request() } },
        { provide: ScalesService, useValue: {} },
        { provide: TranslateSpecialGradesService, useValue: {} },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
      ],
    })
      // The children are not under test.
      .overrideComponent(HistoryListComponent, {
        set: {
          imports: [
            LoadErrorComponent,
            TranslocoDirective,
            AsyncPipe,
            DatePipe,
          ],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(HistoryListComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    config.onUnhandledError = null;
  });

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function shown() {
    return {
      skeleton: !!element().querySelector('lc-list-skeleton'),
      error: !!element().querySelector('[data-cy="load-error"]'),
      content: !!element().querySelector('table'),
      empty: Array.from(element().querySelectorAll('[hlmAlert]')).some(
        (alert) => !alert.closest('[data-cy="load-error"]'),
      ),
    };
  }

  it('offers to try again, and does not claim an empty history, when the first page cannot be loaded', async () => {
    expect(shown()).toEqual({
      skeleton: true,
      error: false,
      content: false,
      empty: false,
    });

    requests[0].error(new HttpErrorResponse({ status: 500 }));
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    expect(onUnhandledError).not.toHaveBeenCalled();
    expect(shown()).toEqual({
      skeleton: false,
      error: true,
      content: false,
      empty: false,
    });
    // No "load more" trigger: it would ask for the page again on its own.
    expect(element().querySelector('[lcInfiniteScroll]')).toBeNull();
    expect(requests.length).toBe(1);

    element()
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual({
      skeleton: true,
      error: false,
      content: false,
      empty: false,
    });

    requests[1].next({ items: [], hasNext: false });
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({
      skeleton: false,
      error: false,
      content: false,
      empty: true,
    });
  });
});
