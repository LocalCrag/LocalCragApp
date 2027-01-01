import { Component, OnInit, inject, DestroyRef, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { EMPTY, throwError } from 'rxjs';
import { catchError, filter, map, switchMap, take } from 'rxjs/operators';
import { select, Store } from '@ngrx/store';
import { TranslocoDirective } from '@jsverse/transloco';
import { Title } from '@angular/platform-browser';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Post } from '../../../models/post';
import { PostsService } from '../../../services/crud/posts.service';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideArrowLeft, lucideFilePen } from '@ng-icons/lucide';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmSeparator } from '@spartan-ng/helm/separator';
import { CommentsComponent } from '../../comments/comments/comments.component';
import { SanitizeHtmlPipe } from '../../shared/pipes/sanitize-html.pipe';
import { DatePipe } from '../../shared/pipes/date.pipe';
import { HasPermissionDirective } from '../../shared/directives/has-permission.directive';
import { PageTitleService } from '../../../services/core/page-title.service';

/**
 * Single news post with discussion.
 */
@Component({
  selector: 'lc-post-detail',
  imports: [
    TranslocoDirective,
    HlmButton,
    HlmSeparator,
    NgIcon,
    RouterLink,
    CommentsComponent,
    SanitizeHtmlPipe,
    DatePipe,
    HasPermissionDirective,
  ],
  templateUrl: './post-detail.component.html',
  providers: [provideIcons({ lucideArrowLeft, lucideFilePen })],
  styleUrl: './post-detail.component.scss',
})
export class PostDetailComponent implements OnInit {
  public readonly post = signal<Post | null>(null);

  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private postsService = inject(PostsService);
  private title = inject(Title);
  private store = inject(Store);
  private destroyRef = inject(DestroyRef);
  private pageTitleService = inject(PageTitleService);

  ngOnInit(): void {
    this.route.paramMap
      .pipe(
        map((p) => p.get('post-slug')),
        filter((slug): slug is string => !!slug),
        switchMap((slug) =>
          this.postsService.getPost(slug).pipe(
            // A deleted or mistyped post is an expected answer: open the
            // not-found page and keep listening for the next post.
            catchError((e) => {
              if (e.status === 404) {
                this.router.navigate(['/not-found']);
                return EMPTY;
              }
              return throwError(() => e);
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((post) => {
        this.post.set(post);
        this.pageTitleService.setTitle(post.title, { heroDefaultBg: true });
        this.store
          .pipe(select(selectInstanceName), take(1))
          .subscribe((instanceName) => {
            this.title.setTitle(`${post.title} - ${instanceName}`);
          });
      });
  }
}
