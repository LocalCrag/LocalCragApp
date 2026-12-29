import {
  ApplicationInitStatus,
  Component,
  forwardRef,
  Input,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { Subject, of } from 'rxjs';
import type { Mock } from 'vitest';
import { Comment } from '../../../models/comment';
import { Line } from '../../../models/line';
import { ObjectType } from '../../../models/object';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { CommentsService } from '../../../services/crud/comments.service';
import { WysiwygEditorComponent } from '../../shared/components/wysiwyg-editor/wysiwyg-editor.component';
import { CommentsContextService } from '../comments-context.service';
import { CommentEditorComponent } from './comment-editor.component';

/** Plain value accessor standing in for the Lexical editor. */
@Component({
  selector: 'lc-wysiwyg-editor',
  template: '',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => WysiwygEditorStub),
      multi: true,
    },
  ],
})
class WysiwygEditorStub implements ControlValueAccessor {
  @Input() toolbar = '';
  @Input() height = '';
  @Input() placeholder = '';
  writeValue(): void {}
  registerOnChange(): void {}
  registerOnTouched(): void {}
}

function line(): Line {
  return Object.assign(new Line(), { id: 'line-1', slug: 'line' });
}

describe('CommentEditorComponent', () => {
  let fixture: ComponentFixture<CommentEditorComponent>;
  let component: CommentEditorComponent;
  let commentsService: { createComment: Mock; updateComment: Mock };
  let context: CommentsContextService;
  let dispatch: Mock;

  async function render(
    inputs: Partial<CommentEditorComponent> = {},
    object: Line | null = line(),
  ) {
    commentsService = {
      createComment: vi.fn((comment: Comment) =>
        of(Object.assign(new Comment(), comment, { id: 'new' })),
      ),
      updateComment: vi.fn((_id: string, message: string) =>
        of(Object.assign(new Comment(), { message })),
      ),
    };
    await TestBed.configureTestingModule({
      imports: [
        CommentEditorComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore(),
        CommentsContextService,
        { provide: CommentsService, useValue: commentsService },
      ],
    })
      .overrideComponent(CommentEditorComponent, {
        remove: { imports: [WysiwygEditorComponent] },
        add: { imports: [WysiwygEditorStub] },
      })
      .compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    context = TestBed.inject(CommentsContextService);
    if (object) {
      context.object = object;
    }
    dispatch = vi.spyOn(TestBed.inject(MockStore), 'dispatch') as Mock;
    fixture = TestBed.createComponent(CommentEditorComponent);
    component = fixture.componentInstance;
    Object.assign(component, inputs);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function buttons(): HTMLButtonElement[] {
    return [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('button'),
    ];
  }

  it('refuses to render without a comment target', async () => {
    await expect(render({}, null)).rejects.toThrow(
      'CommentEditorComponent: object input is required',
    );
  });

  it('requires a message of at most 10,000 characters', async () => {
    await render();
    expect(component.form.get('message')!.hasError('required')).toBe(true);
    component.form.get('message')!.setValue('x'.repeat(10001));
    expect(component.form.get('message')!.hasError('maxlength')).toBe(true);
    component.send();
    expect(commentsService.createComment).not.toHaveBeenCalled();
  });

  it('does not send a whitespace-only message', async () => {
    await render();
    component.form.get('message')!.setValue('   ');
    component.send();
    expect(commentsService.createComment).not.toHaveBeenCalled();
  });

  it('creates a trimmed comment on the context object and resets', async () => {
    await render({ parentId: 'parent-1' });
    const created: Comment[] = [];
    component.created.subscribe((c) => created.push(c));
    component.form.get('message')!.setValue('  <p>Hi</p>  ');
    component.send();

    const sent: Comment = commentsService.createComment.mock.lastCall![0];
    expect(sent.message).toBe('<p>Hi</p>');
    expect(sent.objectType).toBe(ObjectType.Line);
    expect((sent.object as Line).id).toBe('line-1');
    expect(sent.parentId).toBe('parent-1');
    expect(created).toHaveLength(1);
    expect(component.form.get('message')!.value).toBe('');
    expect(component.saving()).toBe(false);
    expect(dispatch).toHaveBeenCalledWith(
      toastNotification('COMMENT_CREATED_SUCCESS'),
    );
  });

  it('sends root comments without a parent', async () => {
    await render();
    component.form.get('message')!.setValue('Root');
    component.send();
    expect(commentsService.createComment.mock.lastCall![0].parentId).toBeNull();
  });

  it('disables posting while a comment is being saved', async () => {
    await render();
    const pending = new Subject<Comment>();
    commentsService.createComment.mockReturnValue(pending);
    component.form.get('message')!.setValue('Hi');
    component.send();
    fixture.detectChanges();
    expect(component.saving()).toBe(true);
    expect(buttons().every((b) => b.disabled)).toBe(true);
  });

  it('edits an existing comment in place and closes the editor', async () => {
    const existing = Object.assign(new Comment(), {
      id: 'c1',
      message: 'Old',
    });
    await render({ commentToEdit: existing, cancelable: true });
    expect(component.form.get('message')!.value).toBe('Old');
    const cancelled = vi.fn();
    component.cancelled.subscribe(cancelled);
    component.form.get('message')!.setValue(' New ');
    component.send();
    expect(commentsService.updateComment).toHaveBeenCalledWith('c1', 'New');
    expect(commentsService.createComment).not.toHaveBeenCalled();
    expect(existing.message).toBe('New');
    expect(cancelled).toHaveBeenCalled();
    expect(dispatch).toHaveBeenCalledWith(
      toastNotification('COMMENT_UPDATED_SUCCESS'),
    );
  });

  it('shows a cancel button only when cancelable and resets on cancel', async () => {
    await render();
    expect(buttons()).toHaveLength(1);
    fixture.destroy();
    TestBed.resetTestingModule();

    await render({ cancelable: true });
    expect(buttons()).toHaveLength(2);
    const cancelled = vi.fn();
    component.cancelled.subscribe(cancelled);
    component.form.get('message')!.setValue('draft');
    buttons()[0].click();
    expect(cancelled).toHaveBeenCalled();
    expect(component.form.get('message')!.value).toBe('');
  });

  // Bug: createComment/updateComment have no error handler, so a failed
  // request leaves `saving` true and the post button disabled for good.
  it.fails('lets the user retry after a failed save', async () => {
    await render();
    const failing = new Subject<Comment>();
    commentsService.createComment.mockReturnValue(failing);
    component.form.get('message')!.setValue('Hi');
    component.send();
    vi.useFakeTimers();
    try {
      // rxjs reports the unhandled error on a timer; never run it.
      failing.error(new Error('500'));
    } finally {
      vi.useRealTimers();
    }
    expect(component.saving()).toBe(false);
  });
});
