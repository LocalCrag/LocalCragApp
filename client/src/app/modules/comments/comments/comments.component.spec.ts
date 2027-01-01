import { TestBed } from '@angular/core/testing';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { Store } from '@ngrx/store';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { of } from 'rxjs';
import { Comment } from '../../../models/comment';
import { Line } from '../../../models/line';
import { CommentsService } from '../../../services/crud/comments.service';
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
