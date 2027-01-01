import {
  AfterViewInit,
  Component,
  computed,
  DestroyRef,
  forwardRef,
  Injector,
  OnInit,
  ViewEncapsulation,
  inject,
  signal,
} from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { ApiService } from '../../../../../services/core/api.service';
import { UploadService } from '../../../../../services/crud/upload.service';
import {
  canEditUploadedImage,
  ImageEditRequest,
} from '../../../../../utility/image-edit';
import {
  ControlValueAccessor,
  NG_VALIDATORS,
  NG_VALUE_ACCESSOR,
  NgControl,
  TouchedChangeEvent,
  ValidationErrors,
  Validator,
} from '@angular/forms';
import { File } from '../../../../../models/file';
import { User } from '../../../../../models/user';
import { Store } from '@ngrx/store';
import { selectInstanceSettingsState } from '../../../../../ngrx/selectors/instance-settings.selectors';
import { selectCurrentUser } from '../../../../../ngrx/selectors/auth.selectors';
import { TranslocoDirective } from '@jsverse/transloco';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { HlmButton } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmProgressImports } from '@spartan-ng/helm/progress';
import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import { ImageEditDialogComponent } from '../image-edit-dialog/image-edit-dialog.component';
import { FileDropZoneComponent } from '../file-drop-zone/file-drop-zone.component';
import { splitFilesByMaxSize, uploadFormFiles } from '../upload-form-files';
import { toastNotification } from '../../../../../ngrx/actions/notifications.actions';
import { sharedLucideIcons } from '../../../utils/prime-icon';

/**
 * A media upload component.
 */
@Component({
  selector: 'lc-multi-image-upload',
  templateUrl: './multi-image-upload.component.html',
  styleUrls: ['./multi-image-upload.component.scss'],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => MultiImageUploadComponent),
      multi: true,
    },
    {
      provide: NG_VALIDATORS,
      useExisting: forwardRef(() => MultiImageUploadComponent),
      multi: true,
    },
    provideIcons(sharedLucideIcons),
  ],
  encapsulation: ViewEncapsulation.None,
  imports: [
    TranslocoDirective,
    NgIcon,
    HlmButton,
    HlmTooltip,
    ...HlmProgressImports,
    ...HlmDialogImports,
    ImageEditDialogComponent,
    FileDropZoneComponent,
  ],
})
export class MultiImageUploadComponent
  implements OnInit, AfterViewInit, ControlValueAccessor, Validator
{
  public uploadUrl: string;
  public readonly isDisabled = signal(false);
  public formControl: NgControl;
  public readonly files = signal<File[]>([]);
  public imageLoading = true;
  public imageLoadingError = false;
  public readonly progress = signal<number | null>(null);
  public readonly progressMode = signal<'determinate' | 'indeterminate'>(
    'determinate',
  );
  public readonly showProgressBar = signal(false);
  public maxImageSize: number;
  public readonly editingFileId = signal<string | null>(null);
  public readonly transforming = signal(false);
  public previewUrl: string | null = null;
  public readonly currentUser = signal<User | null>(null);

  private http = inject(HttpClient);

  private api = inject(ApiService);
  private inj = inject(Injector);
  private store = inject(Store);
  private uploadService = inject(UploadService);
  private destroyRef = inject(DestroyRef);
  private pendingUploads = 0;
  private readonly uploading = signal(false);
  private readonly touched = signal(false);

  /**
   * Saving is blocked while an upload runs. The forms mark their controls as
   * touched on a rejected save, which is when the reason is shown.
   */
  public readonly showUploadingHint = computed(
    () => this.uploading() && this.touched(),
  );

  /**
   * Initializes the uploader component.
   */
  ngOnInit() {
    this.uploadUrl = this.api.uploader.uploadFile();
    this.formControl = this.inj.get(NgControl);
    this.store
      .select(selectInstanceSettingsState)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((settings) => {
        this.maxImageSize = settings?.maxImageSize * 1048576; // Convert to bytes
      });
    this.store
      .select(selectCurrentUser)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((user) => {
        this.currentUser.set(user);
      });
  }

  /**
   * Follows the touched state of the bound control. It is only available once
   * the form directive on the host element has been initialised.
   */
  ngAfterViewInit() {
    const control = this.formControl?.control;
    if (!control) {
      return;
    }
    this.touched.set(control.touched);
    control.events
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => {
        if (event instanceof TouchedChangeEvent) {
          this.touched.set(event.touched);
        }
      });
  }

  /**
   * Registers the onChange method for the ControlValueAccessor.
   *
   * @param fn Function to call on change.
   */
  registerOnChange(fn: any): void {
    this.propagateChange = fn;
  }

  /**
   * Used by the formControl to write a value to the native formControl or any custom value.
   *
   * @param obj Value to write.
   */
  writeValue(obj: any): void {
    this.files.set(Array.isArray(obj) ? obj : obj ? [obj] : []);
  }

  /**
   * Not implemented but needed for the interface.
   */
  registerOnTouched(_fn: any): void {}

  /**
   * Function is replaced in registerOnChange.
   */
  propagateChange = (_: any) => {};

  /**
   * Emits internal value when it changes.
   */
  onChange() {
    this.propagateChange(this.files());
  }

  /**
   * The control is invalid while an upload is running. The value only changes
   * when the upload has ended, so a form saved before that would miss the image.
   */
  validate(): ValidationErrors | null {
    return this.pendingUploads > 0 ? { uploading: true } : null;
  }

  /**
   * Sets the disabled state of the component.
   *
   * @param isDisabled Disabled state.
   */
  setDisabledState(isDisabled: boolean): void {
    this.isDisabled.set(isDisabled);
  }

  /**
   * Sets the given media as current value.
   *
   * @param event Event from PrimeNG containing the original upload response.
   */
  setMedia(event: any) {
    const added = event.originalEvent.body.map((fileBody: any) =>
      File.deserialize(fileBody),
    );
    this.files.update((list) => [...list, ...added]);
    this.imageLoading = true;
    this.imageLoadingError = false;
    this.showProgressBar.set(false);
    this.onChange();
  }

  /**
   * Removes the current media.
   */
  removeMedia(index: number) {
    const removed = this.files()[index];
    this.files.update((list) =>
      list.filter((_, itemIndex) => itemIndex !== index),
    );
    if (removed?.id === this.editingFileId()) {
      this.editingFileId.set(null);
    }
    this.onChange();
  }

  openImageEdit(file: File): void {
    if (!file.width || !file.height || !this.canEdit(file)) {
      return;
    }
    this.editingFileId.set(file.id);
  }

  canEdit(file: File | null | undefined): boolean {
    return canEditUploadedImage(this.currentUser(), file?.createdById);
  }

  onImageEditVisible(open: boolean): void {
    if (!open && this.transforming()) {
      return;
    }
    if (!open) {
      this.editingFileId.set(null);
    }
  }

  get editingFile(): File | null {
    const editingFileId = this.editingFileId();
    if (!editingFileId) {
      return null;
    }
    return this.files().find((file) => file.id === editingFileId) ?? null;
  }

  applyImageEdit(request: ImageEditRequest): void {
    const current = this.editingFile;
    if (!current || this.transforming()) {
      return;
    }
    const previousId = current.id;
    this.transforming.set(true);
    this.uploadService
      .transformFile(current.id, request.rotation, request.crop)
      .subscribe({
        next: (file) => {
          this.files.set(
            this.files().map((existing) =>
              existing.id === previousId ? file : existing,
            ),
          );
          this.onChange();
          this.transforming.set(false);
          this.editingFileId.set(null);
        },
        error: () => {
          this.transforming.set(false);
        },
      });
  }

  onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    this.uploadFiles(files);
  }

  uploadFiles(files: globalThis.File[]): void {
    if (!files.length || this.isDisabled()) {
      return;
    }
    const { accepted, oversized } = splitFilesByMaxSize(
      files,
      this.maxImageSize,
    );
    if (oversized) {
      this.store.dispatch(
        toastNotification(
          'IMAGE_TOO_LARGE',
          {},
          {
            max: Math.round(this.maxImageSize / 1048576),
          },
        ),
      );
    }
    if (!accepted.length) {
      return;
    }
    this.startProgress();
    this.setPendingUploads(this.pendingUploads + 1);
    uploadFormFiles(this.http, this.uploadUrl, accepted, {
      onProgress: (progress) => this.setProgress({ progress }),
      onBody: (body) => {
        this.setPendingUploads(this.pendingUploads - 1);
        this.setMedia({ originalEvent: { body } });
      },
      onError: () => {
        this.setPendingUploads(this.pendingUploads - 1);
        this.showProgressBar.set(false);
      },
    });
  }

  /**
   * Re-runs the validators so the parent form is invalid while an upload runs.
   * The value has not changed, so no value or status event is emitted.
   */
  private setPendingUploads(count: number): void {
    this.pendingUploads = count;
    this.uploading.set(count > 0);
    this.formControl?.control?.updateValueAndValidity({ emitEvent: false });
  }

  /**
   * Starts the progress bar.
   */
  startProgress() {
    this.showProgressBar.set(true);
    this.progress.set(0);
    this.progressMode.set('determinate');
  }

  /**
   * Sets a new progress value.
   * @param event Progress bar event.
   */
  setProgress(event: any) {
    this.progress.set(event.progress);
    if (this.progress() === 100) {
      this.progressMode.set('indeterminate');
      this.progress.set(null);
    }
  }
}
