import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  EventEmitter,
  HostBinding,
  inject,
  Input,
  OnInit,
  Output,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import { Comment } from '../../../models/comment';
import { UserAvatarComponent } from '../../shared/components/user-avatar/user-avatar.component';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TimeAgoPipe } from '../../shared/pipes/time-ago.pipe';
import { CommentEditorComponent } from '../comment-editor/comment-editor.component';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { LoadingState } from '../../../enums/loading-state';
import { map, take } from 'rxjs/operators';
import { CommentsService } from '../../../services/crud/comments.service';
import { CommentsContextService } from '../comments-context.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { combineLatest, forkJoin, Observable, timer } from 'rxjs';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import {
  selectCurrentUser,
  selectIsLoggedIn,
  selectIsModerator,
} from '../../../ngrx/selectors/auth.selectors';
import { select, Store } from '@ngrx/store';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { AsyncPipe, NgTemplateOutlet } from '@angular/common';
import { LanguageService } from '../../../services/core/language.service';
import { SocialInteractionWrapperComponent } from '../../reactions/social-interaction-wrapper/social-interaction-wrapper.component';
import { ApiQueryParams } from '../../../utility/http/query-params';
import { selectSoftGating } from '../../../ngrx/selectors/instance-settings.selectors';
import { openAccountPrompt } from '../../core/account-prompt-dialog/account-prompt-dialog.component';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { MenuItem } from '../../shared/models/menu-item';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmSpinner } from '@spartan-ng/helm/spinner';
import { NgIcon } from '@ng-icons/core';
import { provideIcons } from '@ng-icons/core';
import {
  lucideChevronDown,
  lucideChevronUp,
  lucideEllipsisVertical,
  lucidePencil,
  lucideReply,
  lucideTrash,
} from '@ng-icons/lucide';
import { lucideNameFromPrimeIcon } from '../../shared/utils/prime-icon';
import { SanitizeHtmlPipe } from '../../shared/pipes/sanitize-html.pipe';

import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';

@Component({
  selector: 'lc-comment',
  imports: [
    ...HlmDropdownMenuImports,
    UserAvatarComponent,
    RouterLink,
    TimeAgoPipe,
    CommentEditorComponent,
    TranslocoDirective,
    AsyncPipe,
    NgTemplateOutlet,
    SocialInteractionWrapperComponent,
    HlmButton,
    HlmSpinner,
    NgIcon,
    SanitizeHtmlPipe,
  ],
  templateUrl: './comment.component.html',
  styleUrl: './comment.component.scss',
  encapsulation: ViewEncapsulation.None,
  providers: [
    provideIcons({
      lucideChevronDown,
      lucideChevronUp,
      lucideEllipsisVertical,
      lucidePencil,
      lucideReply,
      lucideTrash,
    }),
  ],
})
export class CommentComponent implements OnInit {
  messageIsHtml(message: string | null | undefined): boolean {
    return !!message && /<\/?[a-zA-Z]/.test(message);
  }

  readonly menuIcon = lucideNameFromPrimeIcon;

  @Input() comment: Comment;
  @Input() isRootComment = true;

  @Output() replyCreated = new EventEmitter<Comment>();

  public readonly isHighlighted = signal(false);

  @HostBinding('class.is-highlighted')
  get highlighted(): boolean {
    return this.isHighlighted();
  }

  public replyActive = false;
  public readonly hasNextPage = signal(false);
  public readonly loadingReplies = signal(LoadingState.DEFAULT);
  public readonly replies = signal<Comment[]>([]);
  public showReplies = false;
  public loadingStates = LoadingState;
  public currentPage = 0;
  public commentsContextService = inject(CommentsContextService);
  public readonly ellipsisMenuItems = signal<MenuItem[]>([]);
  public editModeActive = false;
  public isLoggedIn$: Observable<boolean>;
  public readonly showReplyButton = signal(false);

  private pageSize = 10;
  private commentsService = inject(CommentsService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);
  private translocoService = inject(TranslocoService);
  private store = inject(Store);
  private languageService = inject(LanguageService);
  private dialogService = inject(HlmDialogService);
  private changeDetector = inject(ChangeDetectorRef);
  private loggedIn = false;

  ngOnInit() {
    // Build ellipsis menu based on permissions
    forkJoin([
      this.store.select(selectCurrentUser).pipe(take(1)),
      this.store.select(selectIsModerator).pipe(take(1)),
    ]).subscribe(([currentUser, isModerator]) => {
      this.buildEllipsisMenu(currentUser, isModerator);
      this.languageService.renderedLanguage$
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((rendered) => {
          if (!rendered) return;
          this.buildEllipsisMenu(currentUser, isModerator);
        });
    });
    // Determine if there are replies to load
    if (this.comment.replyCount > 0) {
      this.hasNextPage.set(true);
    }
    // When @username is clicked, highlight the comment that was replied to (fragment will change)
    this.route.fragment
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((fragment) => {
        const highlighted = !!fragment && fragment === this.comment.id;
        this.isHighlighted.set(highlighted);
        if (highlighted) {
          timer(5000)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe(() => {
              this.isHighlighted.set(false);
            });
        }
      });
    this.isLoggedIn$ = this.store.pipe(select(selectIsLoggedIn), take(1));
    combineLatest([
      this.store.select(selectIsLoggedIn),
      this.store.select(selectSoftGating),
    ])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([loggedIn, softGating]) => {
        this.loggedIn = loggedIn;
        this.showReplyButton.set(loggedIn || softGating);
      });
  }

  public onReplyClick(): void {
    if (!this.loggedIn) {
      openAccountPrompt(this.dialogService, this.translocoService);
      return;
    }
    this.setReplyActive();
  }

  public setReplyActive(): void {
    this.replyActive = true;
  }

  public toggleShowReplies(): void {
    this.showReplies = !this.showReplies;
    if (this.showReplies && this.replies().length === 0) {
      this.loadNextPageOfReplies();
    }
  }

  loadNextPageOfReplies() {
    if (this.loadingReplies() !== LoadingState.LOADING && this.hasNextPage()) {
      this.currentPage += 1;
      this.loadingReplies.set(LoadingState.LOADING);
      if (this.currentPage === 1) {
        this.replies.set([]);
      }
      const params: ApiQueryParams = {
        page: this.currentPage,
        'root-id': this.comment.id,
        'per-page': this.pageSize,
      };
      this.commentsService
        .getComments(params)
        .pipe(
          map((comments) => {
            this.replies.update((replies) => [...replies, ...comments.items]);
            this.commentsContextService.addComments(comments.items);
            this.hasNextPage.set(comments.hasNext);
            this.loadingReplies.set(LoadingState.DEFAULT);
          }),
        )
        .subscribe({
          error: () => {
            // Ask for the same page again on the next try.
            this.currentPage -= 1;
            this.loadingReplies.set(LoadingState.DEFAULT);
          },
        });
    }
  }

  onReplyCreated(reply: Comment) {
    if (this.isRootComment) {
      this.replyActive = false;
      this.comment.replyCount += 1;
      this.showReplies = true;
      this.loadNextPageOfReplies();
      if (!this.hasNextPage()) {
        this.replies.update((replies) => [...replies, reply]);
        this.commentsContextService.addComments([reply]);
      }
      this.commentsContextService.notifyCountChanged?.();
    } else {
      this.replyCreated.emit(reply);
      this.replyActive = false;
    }
  }

  scrollToParent(): void {
    const parentElement = document.getElementById(this.comment.parentId);
    if (parentElement) {
      const top =
        parentElement.getBoundingClientRect().top + window.scrollY - 15;
      window.scrollTo({ top, behavior: 'smooth' });
      this.router.navigate([], {
        fragment: this.comment.parentId,
        replaceUrl: true,
      });
    }
  }

  deleteComment(): void {
    this.commentsService.deleteComment(this.comment.id).subscribe(() => {
      this.comment.isDeleted = true;
      this.store.dispatch(toastNotification('COMMENT_DELETE_SUCCESS'));
      this.commentsContextService.notifyCountChanged?.();
      this.changeDetector.markForCheck();
    });
  }

  private buildEllipsisMenu(currentUser: any, isModerator: boolean) {
    const items: MenuItem[] = [];
    const isAuthor = currentUser?.id === this.comment.createdBy?.id;
    if (isAuthor) {
      items.push({
        label: this.translocoService.translate(marker('comments.edit')),
        icon: 'pi pi-pencil',
        command: () => {
          this.editModeActive = true;
        },
      });
    }
    if (isModerator || isAuthor) {
      items.push({
        label: this.translocoService.translate(marker('comments.delete')),
        icon: 'pi pi-trash',
        command: () => this.deleteComment(),
      });
    }
    this.ellipsisMenuItems.set(items);
  }
}
