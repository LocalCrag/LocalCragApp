import {
  ApplicationInitStatus,
  Component,
  EventEmitter,
  Injector,
  Input,
  Output,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { LoadingState } from '../../../enums/loading-state';
import type { Mock } from 'vitest';
import { Comment } from '../../../models/comment';
import { Line } from '../../../models/line';
import { User } from '../../../models/user';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { initialInstanceSettingsState } from '../../../ngrx/reducers/instance-settings.reducers';
import { LanguageService } from '../../../services/core/language.service';
import { CommentsService } from '../../../services/crud/comments.service';
import { SocialInteractionWrapperComponent } from '../../reactions/social-interaction-wrapper/social-interaction-wrapper.component';
import { CommentEditorComponent } from '../comment-editor/comment-editor.component';
import { CommentsContextService } from '../comments-context.service';
import { setRootInjector } from '../../core/root-injector';
import { CommentComponent } from './comment.component';

@Component({
  selector: 'lc-social-interaction-wrapper',
  template: '<ng-content />',
})
class SocialInteractionWrapperStub {
  @Input() reactions: unknown;
  @Input() targetType = '';
  @Input() targetId = '';
  @Input() createdById: string | undefined;
  @Input() hideReactionBar = false;
  @Output() reactionsChange = new EventEmitter<unknown>();
}

@Component({ selector: 'lc-comment-editor', template: '' })
class CommentEditorStub {
  @Input() parentId: string | null = null;
  @Input() cancelable = false;
  @Input() autoFocus = false;
  @Input() commentToEdit: Comment | null = null;
  @Output() created = new EventEmitter<Comment>();
  @Output() cancelled = new EventEmitter<void>();
}

function user(id: string): User {
  return Object.assign(new User(), {
    id,
    firstname: `First-${id}`,
    lastname: `Last-${id}`,
  });
}

function comment(id: string, overrides: Partial<Comment> = {}): Comment {
  return Object.assign(new Comment(), {
    id,
    message: `Message ${id}`,
    createdBy: user('author'),
    replyCount: 0,
    isDeleted: false,
    timeCreated: new Date(),
    parentId: null,
    rootId: null,
    ...overrides,
  });
}

type RenderOptions = {
  comment?: Comment;
  currentUser?: User | null;
  moderator?: boolean;
  softGating?: boolean;
  isRootComment?: boolean;
  replyPages?: { items: Comment[]; hasNext: boolean }[];
};

describe('CommentComponent', () => {
  let fixture: ComponentFixture<CommentComponent>;
  let component: CommentComponent;
  let commentsService: { getComments: Mock; deleteComment: Mock };
  let context: CommentsContextService;
  let dialogOpen: Mock;
  let dispatch: Mock;
  let fragment: BehaviorSubject<string | null>;

  async function render(options: RenderOptions = {}) {
    const pages = [...(options.replyPages ?? [])];
    commentsService = {
      getComments: vi.fn(() =>
        of(pages.shift() ?? { items: [], hasNext: false }),
      ),
      deleteComment: vi.fn(() => of(null)),
    };
    dialogOpen = vi.fn();
    fragment = new BehaviorSubject<string | null>(null);
    const currentUser =
      options.currentUser === undefined ? user('viewer') : options.currentUser;
    if (currentUser) {
      currentUser.moderator = options.moderator ?? false;
    }
    await TestBed.configureTestingModule({
      imports: [
        CommentComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideRouter([]),
        provideMockStore({
          initialState: {
            auth: { authResolved: true, user: currentUser },
            instanceSettings: {
              ...initialInstanceSettingsState,
              softGating: options.softGating ?? false,
            },
          },
        }),
        CommentsContextService,
        { provide: CommentsService, useValue: commentsService },
        { provide: ActivatedRoute, useValue: { fragment } },
        {
          provide: LanguageService,
          useValue: { renderedLanguage$: of(true), calculatedLanguage: 'en' },
        },
        { provide: HlmDialogService, useValue: { open: dialogOpen } },
      ],
    })
      .overrideComponent(CommentComponent, {
        remove: {
          imports: [SocialInteractionWrapperComponent, CommentEditorComponent],
        },
        add: { imports: [SocialInteractionWrapperStub, CommentEditorStub] },
      })
      .compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    setRootInjector(TestBed.inject(Injector));
    context = TestBed.inject(CommentsContextService);
    context.object = Object.assign(new Line(), { id: 'line-1' });
    context.notifyCountChanged = vi.fn();
    dispatch = vi.spyOn(TestBed.inject(MockStore), 'dispatch') as Mock;
    fixture = TestBed.createComponent(CommentComponent);
    component = fixture.componentInstance;
    component.comment = options.comment ?? comment('c1');
    component.isRootComment = options.isRootComment ?? true;
    context.addComments([component.comment]);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  /** Plain field changes need an explicit mark under OnPush-style checking. */
  function refresh(): void {
    fixture.componentRef.changeDetectorRef.markForCheck();
    fixture.detectChanges();
  }

  function labels(): string[] {
    return component.ellipsisMenuItems().map((item) => item.label!);
  }

  function text(): string {
    return (fixture.nativeElement as HTMLElement).textContent!.replace(
      /\s+/g,
      ' ',
    );
  }

  describe('menu permissions', () => {
    it('lets the author edit and delete', async () => {
      await render({ currentUser: user('author') });
      expect(labels()).toEqual(['comments.edit', 'comments.delete']);
      component.ellipsisMenuItems()[0].command!({} as never);
      expect(component.editModeActive).toBe(true);
    });

    it('lets moderators delete comments of others', async () => {
      await render({ moderator: true });
      expect(labels()).toEqual(['comments.delete']);
    });

    it('gives other members no actions', async () => {
      await render();
      expect(labels()).toEqual([]);
      expect(
        (fixture.nativeElement as HTMLElement).querySelector(
          '.ellipsis-button',
        ),
      ).toBeNull();
    });

    it('shows the menu button to authors', async () => {
      await render({ currentUser: user('author') });
      expect(
        (fixture.nativeElement as HTMLElement).querySelector(
          '.ellipsis-button',
        ),
      ).not.toBeNull();
    });
  });

  it('deletes the comment and refreshes the count', async () => {
    await render({ moderator: true });
    component.ellipsisMenuItems()[0].command!({} as never);
    expect(commentsService.deleteComment).toHaveBeenCalledWith('c1');
    expect(component.comment.isDeleted).toBe(true);
    expect(dispatch).toHaveBeenCalledWith(
      toastNotification('COMMENT_DELETE_SUCCESS'),
    );
    expect(context.notifyCountChanged).toHaveBeenCalled();
    refresh();
    expect(text()).toContain('commentDeleted');
    expect(text()).not.toContain('Message c1');
  });

  describe('reply button', () => {
    it('opens the reply editor for logged-in users', async () => {
      await render();
      component.onReplyClick();
      expect(component.replyActive).toBe(true);
      expect(dialogOpen).not.toHaveBeenCalled();
    });

    it('is hidden for anonymous visitors without soft gating', async () => {
      await render({ currentUser: null });
      expect(component.showReplyButton()).toBe(false);
    });

    it('prompts anonymous visitors to sign up under soft gating', async () => {
      await render({ currentUser: null, softGating: true });
      expect(component.showReplyButton()).toBe(true);
      component.onReplyClick();
      expect(component.replyActive).toBe(false);
      expect(dialogOpen).toHaveBeenCalled();
    });
  });

  describe('replies', () => {
    it('loads the first page of replies when expanded', async () => {
      const reply = comment('r1', { parentId: 'c1', rootId: 'c1' });
      await render({
        comment: comment('c1', { replyCount: 1 }),
        replyPages: [{ items: [reply], hasNext: false }],
      });
      expect(component.hasNextPage()).toBe(true);
      component.toggleShowReplies();
      expect(commentsService.getComments).toHaveBeenCalledWith({
        page: 1,
        'root-id': 'c1',
        'per-page': 10,
      });
      expect(component.replies()).toEqual([reply]);
      expect(context.getCommentById('r1')).toBe(reply);
      expect(component.hasNextPage()).toBe(false);

      component.toggleShowReplies();
      component.toggleShowReplies();
      expect(commentsService.getComments).toHaveBeenCalledTimes(1);
    });

    it('does not load replies for a comment without replies', async () => {
      await render();
      component.loadNextPageOfReplies();
      expect(commentsService.getComments).not.toHaveBeenCalled();
    });

    function page(from: number, hasNext: boolean) {
      return {
        items: Array.from({ length: 10 }, (_, i) =>
          comment(`r${from + i}`, { parentId: 'c1', rootId: 'c1' }),
        ),
        hasNext,
      };
    }

    function loadMoreButton(): HTMLButtonElement | undefined {
      return [
        ...(fixture.nativeElement as HTMLElement).querySelectorAll('button'),
      ].find((b) => b.textContent!.includes('loadMoreReplies'));
    }

    it('offers a "load more" button after the first page', async () => {
      await render({
        comment: comment('c1', { replyCount: 25 }),
        replyPages: [page(0, true), page(10, true)],
      });
      component.toggleShowReplies();
      refresh();
      loadMoreButton()!.click();
      expect(component.replies()).toHaveLength(20);
    });

    it('keeps offering more replies after the second page', async () => {
      await render({
        comment: comment('c1', { replyCount: 25 }),
        replyPages: [page(0, true), page(10, true), page(20, false)],
      });
      component.toggleShowReplies();
      refresh();
      loadMoreButton()!.click();
      refresh();
      expect(component.currentPage).toBe(2);
      expect(component.hasNextPage()).toBe(true);
      expect(loadMoreButton()).toBeDefined();
    });

    it('loads the same page again after a failed request', async () => {
      await render({
        comment: comment('c1', { replyCount: 25 }),
        replyPages: [page(0, true), page(10, false)],
      });
      component.toggleShowReplies();
      commentsService.getComments.mockReturnValueOnce(
        throwError(() => new Error('offline')),
      );

      component.loadNextPageOfReplies();

      expect(component.loadingReplies()).toBe(LoadingState.DEFAULT);
      expect(component.replies()).toHaveLength(10);

      component.loadNextPageOfReplies();

      expect(commentsService.getComments).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 2 }),
      );
      expect(component.replies()).toHaveLength(20);
    });

    it('a reply to a root comment is shown right away and bumps the count', async () => {
      await render();
      const reply = comment('r-new', { parentId: 'c1', rootId: 'c1' });
      component.replyActive = true;
      component.onReplyCreated(reply);
      expect(component.replyActive).toBe(false);
      expect(component.comment.replyCount).toBe(1);
      expect(component.showReplies).toBe(true);
      expect(component.replies()).toEqual([reply]);
      expect(context.notifyCountChanged).toHaveBeenCalled();
    });

    it('a reply on a nested comment is passed up to the root', async () => {
      await render({
        isRootComment: false,
        comment: comment('r1', { parentId: 'c0', rootId: 'c0' }),
      });
      const emitted: Comment[] = [];
      component.replyCreated.subscribe((c) => emitted.push(c));
      const reply = comment('r2');
      component.replyActive = true;
      component.onReplyCreated(reply);
      expect(emitted).toEqual([reply]);
      expect(component.replyActive).toBe(false);
      expect(component.replies()).toEqual([]);
    });
  });

  it('highlights the comment linked by the URL fragment for five seconds', async () => {
    vi.useFakeTimers();
    try {
      await render();
      fragment.next('other');
      expect(component.isHighlighted()).toBe(false);
      fragment.next('c1');
      expect(component.isHighlighted()).toBe(true);
      vi.advanceTimersByTime(5000);
      expect(component.isHighlighted()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('detects HTML messages', async () => {
    await render();
    expect(component.messageIsHtml('<p>x</p>')).toBe(true);
    expect(component.messageIsHtml('a < b')).toBe(false);
    expect(component.messageIsHtml(null)).toBe(false);
  });
});
