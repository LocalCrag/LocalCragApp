import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  Component,
  OnInit,
  ViewChild,
  inject,
  signal,
  DestroyRef,
} from '@angular/core';
import { FormDirective } from '../../shared/forms/form.directive';
import {
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { LoadingState } from '../../../enums/loading-state';
import { Store } from '@ngrx/store';
import { ActivatedRoute, Router } from '@angular/router';
import { Title } from '@angular/platform-browser';
import {
  TranslocoDirective,
  TranslocoPipe,
  TranslocoService,
} from '@jsverse/transloco';
import { catchError } from 'rxjs/operators';
import { EMPTY, throwError } from 'rxjs';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { Post } from '../../../models/post';
import { PostsService } from '../../../services/crud/posts.service';
import { WysiwygEditorComponent } from '../../shared/components/wysiwyg-editor/wysiwyg-editor.component';

import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { ControlGroupDirective } from '../../shared/forms/control-group.directive';
import { FormControlDirective } from '../../shared/forms/form-control.directive';
import { IfErrorDirective } from '../../shared/forms/if-error.directive';
import { PageTitleService } from '../../../services/core/page-title.service';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmInput } from '@spartan-ng/helm/input';
import { NgIcon } from '@ng-icons/core';
import { provideIcons } from '@ng-icons/core';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { lucideBan, lucideSave, lucideTrash2 } from '@ng-icons/lucide';
import { LoadingButtonComponent } from '../../shared/components/loading-button/loading-button.component';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

/**
 * Form component for creating, editing and deleting blog posts.
 */
@Component({
  selector: 'lc-post-form',
  imports: [
    LoadingButtonComponent,
    WysiwygEditorComponent,
    ReactiveFormsModule,
    TranslocoDirective,
    TranslocoPipe,
    FormDirective,
    ControlGroupDirective,
    FormControlDirective,
    IfErrorDirective,
    HlmButton,
    HlmInput,
    NgIcon,
    LoadErrorComponent,
  ],
  templateUrl: './post-form.component.html',
  styleUrl: './post-form.component.scss',
  providers: [provideIcons({ lucideBan, lucideSave, lucideTrash2 })],
})
export class PostFormComponent implements OnInit {
  private confirmDialog = inject(ConfirmDialogService);
  @ViewChild(FormDirective) formDirective: FormDirective;

  public postForm: FormGroup;
  public readonly loadingState = signal(LoadingState.LOADING);
  public loadingStates = LoadingState;
  public post: Post;
  public editMode = false;
  /** The post to edit could not be loaded. */
  public readonly loadFailed = signal(false);
  private postSlug: string | null = null;
  private fb = inject(FormBuilder);
  private store = inject(Store);
  private destroyRef = inject(DestroyRef);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private postsService = inject(PostsService);
  private title = inject(Title);
  private translocoService = inject(TranslocoService);
  private pageTitleService = inject(PageTitleService);

  /**
   * Builds the form on component initialization.
   */
  ngOnInit() {
    this.buildForm();
    this.postSlug = this.route.snapshot.paramMap.get('post-slug');
    if (this.postSlug) {
      this.store
        .select(selectInstanceName)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((instanceName) => {
          this.title.setTitle(
            `${this.translocoService.translate(marker('editPostFormBrowserTitle'))} - ${instanceName}`,
          );
        });
      this.editMode = true;
      this.setPageTitle();
      this.postForm.disable();
      this.loadPost();
    } else {
      this.setPageTitle();
      this.store
        .select(selectInstanceName)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((instanceName) => {
          this.title.setTitle(
            `${this.translocoService.translate(marker('postFormBrowserTitle'))} - ${instanceName}`,
          );
        });
      this.loadingState.set(LoadingState.DEFAULT);
    }
  }

  /** Loads the post to edit. Also called to try again after a failed load. */
  loadPost(): void {
    this.loadFailed.set(false);
    this.postsService
      .getPost(this.postSlug)
      .pipe(
        catchError((e) => {
          if (e.status === 404) {
            this.router.navigate(['/not-found']);
            return EMPTY;
          }
          this.loadFailed.set(true);
          // An ended session is handled by the login flow, it is not an
          // error to report.
          return e.status === 401 ? EMPTY : throwError(() => e);
        }),
      )
      .subscribe((post) => {
        this.post = post;
        this.setFormValue();
        this.loadingState.set(LoadingState.DEFAULT);
      });
  }

  private setPageTitle(): void {
    this.pageTitleService.setTitle(
      this.translocoService.translate(
        this.editMode
          ? marker('posts.postForm.editPostTitle')
          : marker('posts.postForm.createPostTitle'),
      ),
    );
  }

  /**
   * Builds the post form.
   */
  private buildForm() {
    this.postForm = this.fb.group({
      title: [null, [Validators.required, Validators.maxLength(120)]],
      text: [null, [Validators.required]],
    });
  }

  /**
   * Sets the form value based on an input sector and enables the form afterwards.
   */
  private setFormValue() {
    this.postForm.enable();
    this.postForm.patchValue({
      title: this.post.title,
      text: this.post.text,
    });
  }

  /**
   * Cancels the form.
   */
  cancel() {
    this.router.navigate(['/news']);
  }

  /**
   * Saves the post and navigates to the post list.
   */
  public savePost() {
    if (this.postForm.valid) {
      this.loadingState.set(LoadingState.LOADING);
      const post = new Post();
      post.title = this.postForm.get('title').value;
      post.text = this.postForm.get('text').value;
      if (this.post) {
        post.slug = this.post.slug;
        this.postsService.updatePost(post).subscribe({
          next: () => {
            this.store.dispatch(toastNotification('POST_UPDATED'));
            this.router.navigate(['/news']);
            this.loadingState.set(LoadingState.DEFAULT);
          },
          error: () => this.loadingState.set(LoadingState.DEFAULT),
        });
      } else {
        this.postsService.createPost(post).subscribe({
          next: () => {
            this.store.dispatch(toastNotification('POST_CREATED'));
            this.router.navigate(['/news']);
            this.loadingState.set(LoadingState.DEFAULT);
          },
          error: () => this.loadingState.set(LoadingState.DEFAULT),
        });
      }
    } else {
      this.formDirective.markAsTouched();
    }
  }

  /**
   * Asks if the post should really get deleted.
   * @param event Click event.
   */
  confirmDeletePost(_event: Event) {
    this.confirmDialog.open({
      message: this.translocoService.translate(
        marker('posts.askReallyWantToDeletePost'),
      ),
      acceptLabel: this.translocoService.translate(marker('posts.yesDelete')),
      rejectLabel: this.translocoService.translate(
        marker('posts.noDontDelete'),
      ),
      destructive: true,
      accept: () => {
        this.deletePost();
      },
    });
  }

  /**
   * Deletes the post and navigates to the post list.
   */
  public deletePost() {
    this.postsService.deletePost(this.post).subscribe(() => {
      this.store.dispatch(toastNotification('POST_DELETED'));
      this.router.navigate(['/news']);
      this.loadingState.set(LoadingState.DEFAULT);
    });
  }
}
