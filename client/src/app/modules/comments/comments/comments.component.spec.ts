import { HttpErrorResponse } from '@angular/common/http';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  provideTransloco,
  TranslocoDirective,
  TranslocoLoader,
} from '@jsverse/transloco';
import { Store } from '@ngrx/store';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { of, Subject } from 'rxjs';
import { Comment } from '../../../models/comment';
import { Line } from '../../../models/line';
import { CommentsService } from '../../../services/crud/comments.service';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { CommentsComponent } from './comments.component';

class EmptyTranslocoLoader implements TranslocoLoader {
  getTranslation() {
    return of({});
  }
}

describe('CommentsComponent', () => {
  const pageSize = 20;

  function comment(id: string): Comment {
    return Object.assign(new Comment(), { id, replyCount: 0 });
  }

  it('does not repeat a comment on the next page after one was created', async () => {
    // Newest first, as the server lists them.
    let serverComments = Array.from({ length: 30 }, (_, i) =>
      comment(`comment-${i + 1}`),
    );
    const getComments = vi.fn((params: { page: number }) => {
      const start = (params.page - 1) * pageSize;
      return of({
        items: serverComments.slice(start, start + pageSize),
        hasNext: start + pageSize < serverComments.length,
      });
    });

    await TestBed.configureTestingModule({
      imports: [CommentsComponent],
      providers: [
        provideTransloco({
          config: {
            availableLangs: ['en'],
            defaultLang: 'en',
            prodMode: true,
          },
          loader: EmptyTranslocoLoader,
        }),
        { provide: Store, useValue: { select: () => of(true) } },
        { provide: HlmDialogService, useValue: { open: vi.fn() } },
        { provide: CommentsService, useValue: { getComments } },
      ],
    }).compileComponents();

    // The template is not rendered: the paging logic under test lives in the
    // component class.
    const component =
      TestBed.createComponent(CommentsComponent).componentInstance;
    const counts: number[] = [];
    component.countChange.subscribe((count) => counts.push(count));
    component.object = Object.assign(new Line(), { id: 'line-1' });
    component.loadFirstPage();
    expect(component.comments().length).toBe(pageSize);

    const created = comment('created');
    serverComments = [created, ...serverComments];
    component.onCommentCreated(created);
    component.loadNextPage();

    const ids = component.comments().map((item) => item.id);
    expect(ids).toEqual(serverComments.map((item) => item.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(counts.at(-1)).toBe(31);
  });
});

describe('CommentsComponent rendered', () => {
  let fixture: ComponentFixture<CommentsComponent>;
  let requests: Subject<{ items: Comment[]; hasNext: boolean }>[];

  beforeEach(async () => {
    requests = [];
    // Only the states of the list are under test, not the comments and editor.
    TestBed.overrideComponent(CommentsComponent, {
      set: {
        imports: [LoadErrorComponent, TranslocoDirective],
        schemas: [NO_ERRORS_SCHEMA],
      },
    });
    await TestBed.configureTestingModule({
      imports: [CommentsComponent],
      providers: [
        provideTransloco({
          config: {
            availableLangs: ['en'],
            defaultLang: 'en',
            prodMode: true,
          },
          loader: EmptyTranslocoLoader,
        }),
        { provide: Store, useValue: { select: () => of(false) } },
        { provide: HlmDialogService, useValue: { open: vi.fn() } },
        {
          provide: CommentsService,
          useValue: {
            getComments: () => {
              const request = new Subject<{
                items: Comment[];
                hasNext: boolean;
              }>();
              requests.push(request);
              return request;
            },
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(CommentsComponent);
    fixture.componentRef.setInput(
      'object',
      Object.assign(new Line(), { id: 'line-1' }),
    );
    fixture.detectChanges();
    await fixture.whenStable();
  });

  function shown() {
    const element = fixture.nativeElement as HTMLElement;
    return {
      skeleton: !!element.querySelector('lc-comments-skeleton'),
      error: !!element.querySelector('[data-cy="load-error"]'),
      empty: !!element.querySelector('[hlmAlert]:not([variant])'),
      rows: element.querySelectorAll('lc-comment').length,
      loadMore: !!element.querySelector('button[lcInfiniteScroll]'),
    };
  }

  it('offers to try again when the first page cannot be loaded', async () => {
    const loading = {
      skeleton: true,
      error: false,
      empty: false,
      rows: 0,
      loadMore: false,
    };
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
      loadMore: false,
    });

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual(loading);

    requests[1].next({
      items: [Object.assign(new Comment(), { id: 'c1', replyCount: 0 })],
      hasNext: false,
    });
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({
      skeleton: false,
      error: false,
      empty: false,
      rows: 1,
      loadMore: false,
    });
  });

  it('says that there are no comments only after an empty page was loaded', async () => {
    requests[0].next({ items: [], hasNext: false });
    requests[0].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({
      skeleton: false,
      error: false,
      empty: true,
      rows: 0,
      loadMore: false,
    });
  });
});
