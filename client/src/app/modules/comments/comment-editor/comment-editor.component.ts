import {
  Component,
  Input,
  Output,
  EventEmitter,
  inject,
  OnInit,
  AfterViewInit,
  ViewChild,
  signal,
} from '@angular/core';
import {
  ReactiveFormsModule,
  FormBuilder,
  FormGroup,
  Validators,
} from '@angular/forms';
import { CommentsService } from '../../../services/crud/comments.service';
import { Comment } from '../../../models/comment';
import { FormDirective } from '../../shared/forms/form.directive';
import { ControlGroupDirective } from '../../shared/forms/control-group.directive';
import { FormControlDirective } from '../../shared/forms/form-control.directive';
import { IfErrorDirective } from '../../shared/forms/if-error.directive';
import { provideIcons } from '@ng-icons/core';
import { lucideMessageSquare } from '@ng-icons/lucide';
import { HlmButton } from '@spartan-ng/helm/button';
import { TranslocoDirective, TranslocoPipe } from '@jsverse/transloco';
import { WysiwygEditorComponent } from '../../shared/components/wysiwyg-editor/wysiwyg-editor.component';
import { getObjectType } from '../../../models/object';
import { CommentsContextService } from '../comments-context.service';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { Store } from '@ngrx/store';
import { LoadingButtonComponent } from '../../shared/components/loading-button/loading-button.component';

@Component({
  selector: 'lc-comment-editor',
  imports: [
    LoadingButtonComponent,
    ReactiveFormsModule,
    FormDirective,
    ControlGroupDirective,
    FormControlDirective,
    IfErrorDirective,
    HlmButton,
    WysiwygEditorComponent,
    TranslocoDirective,
    TranslocoPipe,
  ],
  templateUrl: './comment-editor.component.html',
  styleUrls: ['./comment-editor.component.scss'],
  providers: [provideIcons({ lucideMessageSquare })],
})
export class CommentEditorComponent implements OnInit, AfterViewInit {
  @Input() parentId: string | null = null;
  @Input() cancelable: boolean = false;
  @Input() autoFocus: boolean = false;
  @Input() commentToEdit: Comment | null = null;

  @Output() created = new EventEmitter<Comment>();
  @Output() cancelled = new EventEmitter<void>();

  public form: FormGroup;
  public readonly saving = signal(false);

  private fb = inject(FormBuilder);
  private store = inject(Store);
  private commentsService = inject(CommentsService);
  private commentsContextService = inject(CommentsContextService);
  @ViewChild(WysiwygEditorComponent) private editor?: WysiwygEditorComponent;

  ngOnInit(): void {
    if (!this.commentsContextService.object) {
      throw new Error('CommentEditorComponent: object input is required');
    }
    this.buildForm();
  }

  ngAfterViewInit(): void {
    if (this.autoFocus) {
      this.editor?.focus();
    }
  }

  private buildForm() {
    this.form = this.fb.group({
      message: [
        this.commentToEdit ? this.commentToEdit.message : '',
        [Validators.required, Validators.maxLength(10000)],
      ],
    });
  }

  reset() {
    this.buildForm();
  }

  cancel() {
    this.reset();
    this.cancelled.emit();
  }

  send() {
    if (this.form.invalid) return;
    const message: string = this.form.get('message').value?.trim();
    if (!message) return;
    this.saving.set(true);
    if (!this.commentToEdit) {
      const comment = new Comment();
      comment.message = message;
      comment.objectType = getObjectType(this.commentsContextService.object);
      comment.object = this.commentsContextService.object as any;
      comment.parentId = this.parentId ?? null;
      this.commentsService.createComment(comment).subscribe({
        next: (created) => {
          this.created.emit(created);
          this.reset();
          this.store.dispatch(toastNotification('COMMENT_CREATED_SUCCESS'));
          this.saving.set(false);
        },
        // The error interceptor shows the error; keep the text for a retry.
        error: () => this.saving.set(false),
      });
    } else {
      this.commentsService
        .updateComment(this.commentToEdit.id, message)
        .subscribe({
          next: (updated) => {
            this.commentToEdit.message = updated.message;
            this.reset();
            this.cancelled.emit();
            this.store.dispatch(toastNotification('COMMENT_UPDATED_SUCCESS'));
            this.saving.set(false);
          },
          error: () => this.saving.set(false),
        });
    }
  }
}
