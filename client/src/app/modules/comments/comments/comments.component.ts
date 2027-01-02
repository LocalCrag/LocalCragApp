import {
  Component,
  DestroyRef,
  EventEmitter,
  inject,
  Input,
  OnChanges,
  Output,
  signal,
  SimpleChanges,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommentEditorComponent } from '../comment-editor/comment-editor.component';
import { getObjectType, LCObject } from '../../../models/object';
import { Comment } from '../../../models/comment';
import { LoadingState } from '../../../enums/loading-state';
import {
  appendNewPaginatedItems,
  beginPaginatedPageLoad,
  completePaginatedPageLoad,
  failPaginatedPageLoad,
  loadFirstPaginatedPage,
  PaginatedListView,
} from '../../../utility/paginated-list';
import { CommentsService } from '../../../services/crud/comments.service';
import { CommentsSkeletonComponent } from '../comments-skeleton/comments-skeleton.component';
import { LcInfiniteScrollDirective } from '../../shared/directives/infinite-scroll.directive';
import { TranslocoDirective } from '@jsverse/transloco';
import { CommentComponent } from '../comment/comment.component';
import { CommentsContextService } from '../comments-context.service';
import { ApiQueryParams } from '../../../utility/http/query-params';
import { Store } from '@ngrx/store';
import { selectIsLoggedIn } from '../../../ngrx/selectors/auth.selectors';
import { selectSoftGating } from '../../../ngrx/selectors/instance-settings.selectors';
import { combineLatest } from 'rxjs';
import { TranslocoService } from '@jsverse/transloco';
import { openAccountPrompt } from '../../core/account-prompt-dialog/account-prompt-dialog.component';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmAlert, HlmAlertDescription } from '@spartan-ng/helm/alert';
import { NgIcon } from '@ng-icons/core';
import { provideIcons } from '@ng-icons/core';
import { lucideInfo, lucideMessageSquare } from '@ng-icons/lucide';
import { LoadingButtonComponent } from '../../shared/components/loading-button/loading-button.component';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

@Component({
  selector: 'lc-comments',
  imports: [
    LoadingButtonComponent,
    CommentEditorComponent,
    CommentsSkeletonComponent,
    LcInfiniteScrollDirective,
    TranslocoDirective,
    CommentComponent,
    HlmButton,
    HlmAlert,
    HlmAlertDescription,
    NgIcon,
    LoadErrorComponent,
  ],
  templateUrl: './comments.component.html',
  styleUrl: './comments.component.scss',
  providers: [
    CommentsContextService,
    provideIcons({ lucideInfo, lucideMessageSquare }),
  ],
})
export class CommentsComponent implements OnChanges, PaginatedListView {
  /** Target entity to list/create comments for. */
  @Input({ required: true }) object!: LCObject;
  /** Tighter layout for side panels / tabs. */
  @Input() compact = false;
  @Output() countChange = new EventEmitter<number>();

  public readonly comments = signal<Comment[]>([]);
  public loadingStates = LoadingState;
  public commentsContextService = inject(CommentsContextService);
  public readonly loggedIn = signal(false);
  public readonly softGating = signal(false);

  /** Written by the paginated-list helpers; the setters notify the template. */
  private readonly loadingState = signal<LoadingState>(
    LoadingState.INITIAL_LOADING,
  );
  private readonly pageIndex = signal(0);
  private readonly morePages = signal(true);
  /** Written by the paginated-list helpers: the first page failed to load. */
  private readonly firstPageFailedState = signal(false);

  private destroyRef = inject(DestroyRef);
  private dialogService = inject(HlmDialogService);
  private translocoService = inject(TranslocoService);
  private store = inject(Store);
  private commentsService = inject(CommentsService);

  get loading(): LoadingState {
    return this.loadingState();
  }
  set loading(value: LoadingState) {
    this.loadingState.set(value);
  }

  get currentPage(): number {
    return this.pageIndex();
  }
  set currentPage(value: number) {
    this.pageIndex.set(value);
  }

  get hasNextPage(): boolean {
    return this.morePages();
  }
  set hasNextPage(value: boolean) {
    this.morePages.set(value);
  }

  get firstPageFailed(): boolean {
    return this.firstPageFailedState();
  }
  set firstPageFailed(value: boolean) {
    this.firstPageFailedState.set(value);
  }

  constructor() {
    combineLatest([
      this.store.select(selectIsLoggedIn),
      this.store.select(selectSoftGating),
    ])
      .pipe(takeUntilDestroyed())
      .subscribe(([loggedIn, softGating]) => {
        this.loggedIn.set(loggedIn);
        this.softGating.set(softGating);
      });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['object'] || !this.object?.id) {
      return;
    }
    this.commentsContextService.object = this.object;
    this.commentsContextService.notifyCountChanged = () => this.emitCount();
    this.countChange.emit(0);
    this.loadFirstPage();
  }

  loadFirstPage(): void {
    loadFirstPaginatedPage(this, () => this.loadNextPage());
  }

  loadNextPage(): void {
    const objectId = this.object?.id;
    if (!objectId) {
      return;
    }

    const page = beginPaginatedPageLoad(this, () => {
      this.comments.set([]);
    });
    if (page === null) {
      return;
    }
    const params: ApiQueryParams = {
      page: this.currentPage,
      'per-page': 20,
      'object-type': getObjectType(this.object),
      'object-id': objectId,
    };
    this.commentsService
      .getComments(params)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (pageResult) => {
          // A comment created here moved the later ones down by one, so the
          // page can start with comments that are already loaded.
          const loaded = this.comments();
          const comments = appendNewPaginatedItems(loaded, pageResult.items);
          this.comments.set(comments);
          this.commentsContextService.addComments(
            comments.slice(loaded.length),
          );
          completePaginatedPageLoad(this, pageResult.hasNext);
          this.emitCount();
        },
        error: () => {
          failPaginatedPageLoad(this);
        },
      });
  }

  promptForAccount(): void {
    openAccountPrompt(this.dialogService, this.translocoService);
  }

  onCommentCreated(comment: Comment): void {
    this.comments.update((comments) => [comment, ...comments]);
    this.commentsContextService.addComments([comment]);
    this.emitCount();
  }

  private emitCount(): void {
    const total = this.comments().reduce((sum, comment) => {
      const replies = comment.replyCount ?? 0;
      if (comment.isDeleted) {
        return sum + replies;
      }
      return sum + 1 + replies;
    }, 0);
    this.countChange.emit(total);
  }
}
