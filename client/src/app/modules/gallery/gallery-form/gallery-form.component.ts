import {
  ChangeDetectorRef,
  AfterViewInit,
  Component,
  DestroyRef,
  OnInit,
  ViewChild,
  ViewEncapsulation,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormDirective } from '../../shared/forms/form.directive';
import {
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { GalleryService } from '../../../services/crud/gallery.service';
import { GalleryImage } from '../../../models/gallery-image';
import { LoadingState } from '../../../enums/loading-state';
import { TranslocoDirective, TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronDown, lucideInfo } from '@ng-icons/lucide';

import { Searchable } from '../../../models/searchable';
import { Tag } from '../../../models/tag';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { Store } from '@ngrx/store';
import { map } from 'rxjs/operators';
import { ControlGroupDirective } from '../../shared/forms/control-group.directive';
import { FormControlDirective } from '../../shared/forms/form-control.directive';
import { IfErrorDirective } from '../../shared/forms/if-error.directive';
import { SingleImageUploadComponent } from '../../shared/forms/controls/single-image-upload/single-image-upload.component';
import { TagInputComponent } from '../../shared/forms/controls/tag-input/tag-input.component';
import { ObjectUtilsService } from '../../../services/utils/object-utils.service';
import { BrnDialogRef, injectBrnDialogContext } from '@spartan-ng/brain/dialog';
import { HlmCheckbox } from '@spartan-ng/helm/checkbox';
import { HlmTextarea } from '@spartan-ng/helm/textarea';
import { Coordinates } from '../../../interfaces/coordinates.interface';
import { CoordinatesComponent } from '../../shared/forms/controls/coordinates/coordinates.component';
import { File } from '../../../models/file';
import { LoadingButtonComponent } from '../../shared/components/loading-button/loading-button.component';

@Component({
  selector: 'lc-gallery-form',
  imports: [
    LoadingButtonComponent,
    TranslocoDirective,
    TranslocoPipe,
    ReactiveFormsModule,
    FormDirective,
    ControlGroupDirective,
    FormControlDirective,
    IfErrorDirective,
    SingleImageUploadComponent,
    TagInputComponent,
    HlmCheckbox,
    HlmTextarea,
    CoordinatesComponent,
    NgIcon,
  ],
  providers: [provideIcons({ lucideChevronDown, lucideInfo })],
  templateUrl: './gallery-form.component.html',
  styleUrl: './gallery-form.component.scss',
  encapsulation: ViewEncapsulation.None,
})
export class GalleryFormComponent implements OnInit, AfterViewInit {
  @ViewChild(FormDirective) formDirective: FormDirective;

  /** Same limit as the server (GALLERY_DESCRIPTION_MAX_LENGTH). */
  public readonly descriptionMaxLength = 2000;

  public galleryImageForm: FormGroup;
  public editMode = false;
  public galleryImage: GalleryImage;
  public readonly loadingState = signal(LoadingState.DEFAULT);
  public loadingStates = LoadingState;
  /** True after a newly uploaded photo filled the coordinates from its EXIF GPS. */
  public readonly gpsFromExif = signal(false);
  private prefilledFileId: string | null = null;
  private context = injectBrnDialogContext<Record<string, any>>();

  private fb = inject(FormBuilder);
  private store = inject(Store);
  private ref = inject(BrnDialogRef);
  private galleryService = inject(GalleryService);
  private objectUtilsService = inject(ObjectUtilsService);
  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);

  ngOnInit() {
    this.buildForm();
    if (this.context.galleryImage) {
      this.loadingState.set(LoadingState.LOADING);
      this.editMode = true;
      this.galleryImageForm.disable();
      this.galleryImage = this.context.galleryImage;
      this.setFormValue();
      this.loadingState.set(LoadingState.DEFAULT);
    } else {
      this.galleryImageForm.get('searchables').disable();
      this.objectUtilsService
        .getObject(
          this.context.defaultSearchableType,
          this.context.defaultSearchableSlug,
        )
        .pipe(map(Searchable.fromObject))
        .subscribe({
          next: (searchable) => {
            this.galleryImageForm.get('searchables').setValue([searchable]);
            this.cdr.markForCheck();
          },
          complete: () => {
            this.galleryImageForm.get('searchables').enable();
            this.cdr.markForCheck();
          },
          // Without this the tags stay locked when the preset can't be loaded.
          error: () => {
            this.galleryImageForm.get('searchables').enable();
            this.cdr.markForCheck();
          },
        });
    }
  }

  ngAfterViewInit() {
    // lc-coordinates installs its own validator during its AfterViewInit,
    // which runs before this one. Re-apply the publish requirement after that.
    this.syncGpsInputs();
  }

  private buildForm() {
    this.galleryImageForm = this.fb.group({
      image: [null, [Validators.required]],
      description: ['', [Validators.maxLength(this.descriptionMaxLength)]],
      searchables: [[], [Validators.required]],
      publishGps: [false],
      coordinates: [null as Coordinates | null],
    });
    this.galleryImageForm
      .get('publishGps')
      .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.syncGpsInputs());
    this.galleryImageForm
      .get('image')
      .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((image: File | null) => this.prefillGps(image));
  }

  private prefillGps(image: File | null) {
    if (this.editMode) {
      return;
    }
    if (image?.exifLat == null || image?.exifLng == null) {
      this.prefilledFileId = null;
      if (!this.gpsFromExif()) {
        return;
      }
      this.gpsFromExif.set(false);
      this.galleryImageForm.patchValue({
        publishGps: false,
        coordinates: null,
      });
      this.syncGpsInputs();
      return;
    }
    if (this.prefilledFileId === image.id) {
      return;
    }
    this.prefilledFileId = image.id;
    this.gpsFromExif.set(true);
    this.galleryImageForm.patchValue({
      publishGps: false,
      coordinates: { lat: image.exifLat, lng: image.exifLng },
    });
    this.syncGpsInputs();
  }

  private syncGpsInputs() {
    const coordinates = this.galleryImageForm.get('coordinates');
    const publishExif =
      this.gpsFromExif() &&
      this.galleryImageForm.get('publishGps').value === true;
    if (publishExif) {
      coordinates.setValidators([Validators.required]);
    } else {
      coordinates.clearValidators();
    }
    if (this.gpsFromExif() && !publishExif) {
      coordinates.disable({ emitEvent: false });
    } else {
      coordinates.enable({ emitEvent: false });
    }
    coordinates.updateValueAndValidity({ emitEvent: false });
  }

  private setFormValue() {
    this.galleryImageForm.enable();
    const hasGps =
      this.galleryImage.lat != null && this.galleryImage.lng != null;
    this.galleryImageForm.patchValue({
      image: this.galleryImage.image,
      description: this.galleryImage.description ?? '',
      searchables: this.galleryImage.tags.map(Tag.toSearchable),
      publishGps: hasGps,
      coordinates: hasGps
        ? { lat: this.galleryImage.lat, lng: this.galleryImage.lng }
        : null,
    });
    this.syncGpsInputs();
    this.galleryImageForm.get('image').disable(); // Images cannot be changed, only tags
  }

  public saveGalleryImage() {
    if (this.galleryImageForm.invalid) {
      this.formDirective.markAsTouched();
      return;
    }
    this.loadingState.set(LoadingState.LOADING);
    const galleryImage = new GalleryImage();
    galleryImage.image = this.galleryImageForm.get('image').value;
    const description = (
      this.galleryImageForm.get('description').value as string | null
    )?.trim();
    galleryImage.description = description ? description : null;
    galleryImage.tags = (
      this.galleryImageForm.get('searchables').value as Searchable[]
    ).map(Tag.fromSearchable);
    const publishGps =
      !this.gpsFromExif() ||
      this.galleryImageForm.get('publishGps').value === true;
    const coordinates = publishGps
      ? (this.galleryImageForm.get('coordinates').value as Coordinates | null)
      : null;
    galleryImage.lat = coordinates?.lat ?? null;
    galleryImage.lng = coordinates?.lng ?? null;
    const request = this.editMode
      ? this.galleryService.updateGalleryImage(
          Object.assign(galleryImage, {
            id: this.galleryImage.id,
          }),
        )
      : this.galleryService.createGalleryImage(galleryImage);
    request.subscribe({
      next: (saved) => {
        this.loadingState.set(LoadingState.DEFAULT);
        if (!this.editMode) {
          this.store.dispatch(toastNotification('GALLERY_IMAGE_CREATED'));
        }
        this.ref.close(saved);
      },
      error: () => {
        this.loadingState.set(LoadingState.DEFAULT);
      },
    });
  }
}
