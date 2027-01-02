import { NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { NO_ERRORS_SCHEMA, Pipe, PipeTransform } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  provideTransloco,
  TranslocoDirective,
  TranslocoLoader,
} from '@jsverse/transloco';
import { Store } from '@ngrx/store';
import { of, Subject } from 'rxjs';
import { RatingControversy } from '../../../models/rating-controversy';
import { PageTitleService } from '../../../services/core/page-title.service';
import { RatingControversiesService } from '../../../services/crud/rating-controversies.service';
import { ScalesService } from '../../../services/crud/scales.service';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { RatingControversiesPageComponent } from './rating-controversies-page.component';

@Pipe({ name: 'date' })
class DateStubPipe implements PipeTransform {
  transform(): string {
    return '';
  }
}

class EmptyTranslocoLoader implements TranslocoLoader {
  getTranslation() {
    return of({});
  }
}

describe('RatingControversiesPageComponent', () => {
  it('loads the row that moved up after a row was dismissed', async () => {
    let serverRows = Array.from(
      { length: 45 },
      (_, i) => ({ id: `line-${i + 1}` }) as RatingControversy,
    );
    const list = vi.fn((page: number, perPage: number) => {
      const start = (page - 1) * perPage;
      return of({
        kind: 'fa',
        items: serverRows.slice(start, start + perPage),
        hasNext: start + perPage < serverRows.length,
        compareGrades: true,
        compareRatings: true,
        compareFa: true,
      });
    });
    const dismiss = vi.fn((id: string) => {
      serverRows = serverRows.filter((row) => row.id !== id);
      return of(undefined);
    });

    await TestBed.configureTestingModule({
      imports: [RatingControversiesPageComponent],
      providers: [
        provideTransloco({
          config: {
            availableLangs: ['en'],
            defaultLang: 'en',
            prodMode: true,
          },
          loader: EmptyTranslocoLoader,
        }),
        { provide: Store, useValue: { select: () => of({ user: null }) } },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
        { provide: ScalesService, useValue: {} },
        { provide: RatingControversiesService, useValue: { list, dismiss } },
      ],
    }).compileComponents();

    // The template is not rendered: the paging logic under test lives in the
    // component class.
    const component = TestBed.createComponent(
      RatingControversiesPageComponent,
    ).componentInstance;
    component.ngOnInit();
    expect(component.rows().length).toBe(20);

    component.dismiss(component.rows()[0]);
    component.loadNextPage();
    component.loadNextPage();
    component.loadNextPage();

    expect(component.rows().map((row) => row.id)).toEqual(
      serverRows.map((row) => row.id),
    );
    expect(component.hasNextPage).toBe(false);
  });
});

describe('RatingControversiesPageComponent rendered', () => {
  let fixture: ComponentFixture<RatingControversiesPageComponent>;
  let requests: Subject<unknown>[];

  beforeEach(async () => {
    requests = [];
    // Only the states of the page are under test, not the rows and filters.
    TestBed.overrideComponent(RatingControversiesPageComponent, {
      set: {
        imports: [
          LoadErrorComponent,
          TranslocoDirective,
          NgTemplateOutlet,
          DateStubPipe,
        ],
        schemas: [NO_ERRORS_SCHEMA],
      },
    });
    await TestBed.configureTestingModule({
      imports: [RatingControversiesPageComponent],
      providers: [
        provideTransloco({
          config: {
            availableLangs: ['en'],
            defaultLang: 'en',
            prodMode: true,
          },
          loader: EmptyTranslocoLoader,
        }),
        { provide: Store, useValue: { select: () => of({ user: null }) } },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
        { provide: ScalesService, useValue: {} },
        {
          provide: RatingControversiesService,
          useValue: {
            list: () => {
              const request = new Subject<unknown>();
              requests.push(request);
              return request;
            },
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(RatingControversiesPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  function shown() {
    const element = fixture.nativeElement as HTMLElement;
    return {
      skeleton: !!element.querySelector(
        '[data-cy="rating-controversies-skeleton"]',
      ),
      error: !!element.querySelector('[data-cy="load-error"]'),
      empty: !!element.querySelector('[hlmAlert]:not([variant])'),
      rows: element.querySelectorAll('article[data-cy^="rating-controversy-"]')
        .length,
    };
  }

  it('offers to try again when the first page cannot be loaded', async () => {
    const loading = { skeleton: true, error: false, empty: false, rows: 0 };
    expect(shown()).toEqual(loading);

    requests[0].error(new HttpErrorResponse({ status: 500 }));
    await fixture.whenStable();

    // The "load more" trigger asks for the next page whenever it is on
    // screen: it must be gone, or the failed page is requested in a loop.
    expect(
      (fixture.nativeElement as HTMLElement).querySelector(
        '[lcInfiniteScroll]',
      ),
    ).toBeNull();
    expect(requests.length).toBe(1);

    expect(shown()).toEqual({
      skeleton: false,
      error: true,
      empty: false,
      rows: 0,
    });

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual(loading);

    requests[1].next({
      kind: 'fa',
      items: [{ id: 'line-1', slug: 'line-1', faLogs: [] }],
      hasNext: false,
      compareGrades: true,
      compareRatings: true,
      compareFa: true,
    });
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({
      skeleton: false,
      error: false,
      empty: false,
      rows: 1,
    });
  });
});
