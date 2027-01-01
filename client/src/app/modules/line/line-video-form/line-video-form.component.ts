import {
  afterNextRender,
  booleanAttribute,
  Component,
  DestroyRef,
  EventEmitter,
  forwardRef,
  inject,
  Injector,
  Input,
  OnInit,
  Output,
  signal,
  ViewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  ControlValueAccessor,
  FormBuilder,
  FormGroup,
  NG_VALIDATORS,
  NG_VALUE_ACCESSOR,
  NgControl,
  ReactiveFormsModule,
  TouchedChangeEvent,
  ValidationErrors,
  Validator,
  Validators,
} from '@angular/forms';
import {
  TranslocoDirective,
  TranslocoPipe,
  TranslocoService,
} from '@jsverse/transloco';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideClock, lucideTrash2, lucideX } from '@ng-icons/lucide';
import { Store } from '@ngrx/store';
import { filter, map, pairwise, startWith } from 'rxjs/operators';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmProgress, HlmProgressIndicator } from '@spartan-ng/helm/progress';
import { HlmSelectImports } from '@spartan-ng/helm/select';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { selectInstanceSettingsState } from '../../../ngrx/selectors/instance-settings.selectors';
import { UploadService } from '../../../services/crud/upload.service';
import { providerForUrl } from '../../../utility/video-source';
import { externalVideoUrlValidator } from '../../../utility/validators/external-video-url.validator';
import { startSecondsValidator } from '../../../utility/validators/start-seconds.validator';
import { FileDropZoneComponent } from '../../shared/forms/controls/file-drop-zone/file-drop-zone.component';
import { ControlGroupDirective } from '../../shared/forms/control-group.directive';
import { FormControlDirective } from '../../shared/forms/form-control.directive';
import { FormDirective } from '../../shared/forms/form.directive';
import { IfErrorDirective } from '../../shared/forms/if-error.directive';
import { Video } from '../../../models/video';

let nextLineVideoId = 0;

@Component({
  selector: 'lc-line-video-form',
  templateUrl: './line-video-form.component.html',
  styleUrl: './line-video-form.component.scss',
  host: {
    '[class.plain]': '!bordered',
  },
  providers: [
    provideIcons({ lucideClock, lucideTrash2, lucideX }),
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => LineVideoFormComponent),
      multi: true,
    },
    {
      provide: NG_VALIDATORS,
      useExisting: forwardRef(() => LineVideoFormComponent),
      multi: true,
    },
  ],
  imports: [
    ReactiveFormsModule,
    TranslocoDirective,
    TranslocoPipe,
    NgIcon,
    FormDirective,
    ControlGroupDirective,
    FormControlDirective,
    IfErrorDirective,
    HlmButton,
    HlmInput,
    HlmProgress,
    HlmProgressIndicator,
    ...HlmSelectImports,
    FileDropZoneComponent,
  ],
})
export class LineVideoFormComponent
  implements ControlValueAccessor, Validator, OnInit
{
  /** Shows the remove button used by the line editor's video list. */
  @Input({ transform: booleanAttribute }) removable = false;
  /** The line editor draws each video as a card. The dialog leaves the frame off. */
  @Input({ transform: booleanAttribute }) bordered = true;
  /** Line videos can be uploaded. Ascent videos are links only. */
  @Input({ transform: booleanAttribute })
  set allowUpload(value: boolean) {
    this._allowUpload = value;
    if (this.form) {
      this.applyValidators();
    }
  }
  get allowUpload(): boolean {
    return this._allowUpload;
  }
  @Output() remove = new EventEmitter<void>();

  @ViewChild(FormDirective) formDirective: FormDirective;

  readonly form: FormGroup;
  readonly uploading = signal(false);
  readonly uploadProgress = signal<number | null>(null);
  readonly uploadIndeterminate = signal(false);
  readonly videoUploadsEnabled = toSignal(
    inject(Store)
      .select(selectInstanceSettingsState)
      .pipe(map((settings) => settings.videoUploadsEnabled === true)),
    { initialValue: false },
  );
  readonly fieldId = `line-video-${nextLineVideoId++}`;

  /** The video passed in. The form edits a copy and does not write back onto it. */
  private _allowUpload = true;
  private video: Video | null = null;
  private writing = false;
  /** Source switches should not mark the newly shown field as touched. */
  private sourceChange = false;
  private onChange: (value: Video) => void = () => {};
  private onTouched: () => void = () => {};
  private validatorChange: () => void = () => {};
  private defaultTitle: string;
  private uploadService = inject(UploadService);
  private store = inject(Store);
  private translocoService = inject(TranslocoService);
  private destroyRef = inject(DestroyRef);
  private injector = inject(Injector);

  constructor() {
    const fb = inject(FormBuilder);
    this.defaultTitle = this.translocoService.translate(marker('videoTitle'));
    this.form = fb.group({
      source: ['link'],
      url: [null],
      title: [
        this.defaultTitle,
        [Validators.required, Validators.maxLength(120)],
      ],
      fileId: [null],
      startSeconds: [null, [startSecondsValidator()]],
      showStart: [false],
      legacyUrl: [null],
      fileLabel: [''],
    });
    this.applyValidators();
    // FormControlName assigns the control after ngOnInit. Reading it earlier
    // throws and aborts the dialog before it can render or center.
    afterNextRender(() => {
      const control = this.injector.get(NgControl).control;
      if (!control) {
        return;
      }
      control.events
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((event) => {
          if (event instanceof TouchedChangeEvent && event.touched) {
            this.form.markAllAsTouched();
            this.formDirective?.markAsTouched();
          }
        });
    });
  }

  ngOnInit() {
    const sourceControl = this.form.get('source');
    sourceControl.valueChanges
      .pipe(
        startWith(sourceControl.value),
        pairwise(),
        filter(([previous, next]) => previous !== next),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(([, source]) => {
        // The source change also emits form valueChanges. Skip marking the
        // parent touched, or the empty url/file field shows its required error.
        this.sourceChange = true;
        if (source === 'link') {
          this.form.patchValue(
            {
              fileId: null,
              fileLabel: '',
              url: this.form.get('legacyUrl').value,
            },
            { emitEvent: false },
          );
        } else {
          this.form.patchValue(
            { url: null, fileId: null, fileLabel: '' },
            { emitEvent: false },
          );
        }
        this.form.get('url').markAsUntouched();
        this.form.get('fileId').markAsUntouched();
        this.applyValidators();
      });
    this.form
      .get('url')
      .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((url) => {
        if (providerForUrl(url) === 'instagram') {
          this.form.patchValue(
            { showStart: false, startSeconds: null },
            { emitEvent: false },
          );
        }
      });
    this.form.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (this.writing) {
          return;
        }
        this.onChange(this.videoFromForm());
        if (this.sourceChange) {
          this.sourceChange = false;
          return;
        }
        this.onTouched();
      });
    this.form.statusChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.validatorChange());
  }

  writeValue(value: Video | null): void {
    const normalized = Video.forLineForm(value, this.defaultTitle);
    if (!this.allowUpload) {
      normalized.source = 'link';
      normalized.fileId = null;
      normalized.fileLabel = '';
    }
    this.video = normalized;
    this.writing = true;
    this.form.patchValue(this.video, { emitEvent: false });
    this.applyValidators();
    this.writing = false;
  }

  registerOnChange(fn: (value: Video) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    if (isDisabled) {
      this.form.disable({ emitEvent: false });
      return;
    }
    this.form.enable({ emitEvent: false });
  }

  validate(): ValidationErrors | null {
    return this.form.valid ? null : { lineVideo: true };
  }

  registerOnValidatorChange(fn: () => void): void {
    this.validatorChange = fn;
  }

  /** Source choice and the upload field. Hidden when uploads are off or disallowed. */
  offersUpload(): boolean {
    return (
      this.allowUpload &&
      (this.videoUploadsEnabled() || this.form.get('source').value === 'upload')
    );
  }

  sourceLabel = (value: unknown): string => {
    if (value === 'link') {
      return this.translocoService.translate('line.lineForm.videoSourceLink');
    }
    if (value === 'upload') {
      return this.translocoService.translate('line.lineForm.videoSourceUpload');
    }
    return '';
  };

  allowsVideoStart(): boolean {
    return (
      this.form.get('source').value === 'upload' ||
      providerForUrl(this.form.get('url').value) !== 'instagram'
    );
  }

  showVideoStart() {
    this.form.get('showStart').setValue(true);
  }

  hideVideoStart() {
    this.form.patchValue({ showStart: false, startSeconds: null });
  }

  uploadVideo(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    this.uploadVideoFile(file);
  }

  uploadVideoFile(file: File | undefined) {
    if (
      !file ||
      !this.allowUpload ||
      !this.videoUploadsEnabled() ||
      this.uploading()
    ) {
      return;
    }
    this.uploading.set(true);
    this.uploadProgress.set(0);
    this.uploadIndeterminate.set(false);
    const previousFileLabel = this.form.get('fileLabel').value;
    this.form.patchValue({ fileLabel: file.name });
    this.uploadService
      .uploadFileWithProgress(file)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (update) => {
          if (update.file) {
            this.form.patchValue({
              source: 'upload',
              fileId: update.file.id,
              url: update.file.path,
              fileLabel: update.file.originalFilename || file.name,
            });
            this.applyValidators();
            this.clearUploadProgress();
            return;
          }
          if (!update.total || update.loaded >= update.total) {
            this.uploadIndeterminate.set(true);
            this.uploadProgress.set(null);
            return;
          }
          this.uploadIndeterminate.set(false);
          this.uploadProgress.set(
            Math.round((100 * update.loaded) / update.total),
          );
        },
        error: () => {
          // The form still holds the previous file (or none), so the label
          // must name that one again and not the file that failed.
          this.form.patchValue({ fileLabel: previousFileLabel });
          this.clearUploadProgress();
          this.store.dispatch(toastNotification('UNKNOWN_ERROR'));
        },
      });
  }

  private videoFromForm(): Video {
    const raw = this.form.getRawValue();
    const upload = this.allowUpload && raw.source === 'upload';
    const instagram = !upload && providerForUrl(raw.url) === 'instagram';
    const video = new Video();
    video.id = this.video?.id ?? null;
    video.url = upload ? raw.url : (raw.url || '').trim();
    video.title = (raw.title || '').trim();
    video.source = upload ? 'upload' : 'link';
    video.fileId = upload ? raw.fileId : null;
    video.startSeconds =
      instagram ||
      !raw.showStart ||
      raw.startSeconds === null ||
      raw.startSeconds === ''
        ? null
        : Number(raw.startSeconds);
    video.showStart = raw.showStart;
    video.legacyUrl = raw.legacyUrl;
    video.fileLabel = raw.fileLabel;
    return video;
  }

  private applyValidators() {
    const upload =
      this.allowUpload && this.form.get('source').value === 'upload';
    const url = this.form.get('url');
    const fileId = this.form.get('fileId');
    if (upload) {
      url.setValidators([]);
      fileId.setValidators([Validators.required]);
    } else {
      url.setValidators([
        Validators.required,
        externalVideoUrlValidator(this.form.get('legacyUrl').value),
      ]);
      fileId.setValidators([]);
    }
    url.updateValueAndValidity({ emitEvent: false });
    fileId.updateValueAndValidity({ emitEvent: false });
    this.validatorChange();
  }

  private clearUploadProgress() {
    this.uploading.set(false);
    this.uploadProgress.set(null);
    this.uploadIndeterminate.set(false);
  }
}
