import {
  Component,
  DestroyRef,
  OnInit,
  QueryList,
  ViewChild,
  ViewChildren,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormDirective } from '../../shared/forms/form.directive';
import {
  FormArray,
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { LoadingState } from '../../../enums/loading-state';
import { Store } from '@ngrx/store';
import { ActivatedRoute, Router } from '@angular/router';
import {
  TRANSLOCO_SCOPE,
  TranslocoDirective,
  TranslocoPipe,
  TranslocoService,
} from '@jsverse/transloco';
import { catchError, concatMap, switchMap, tap, toArray } from 'rxjs/operators';
import { EMPTY, forkJoin, from, Observable, throwError } from 'rxjs';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { MapMarkerType } from '../../../enums/map-marker-type';
import { Coordinates } from '../../../interfaces/coordinates.interface';
import { MapMarker } from '../../../models/map-marker';
import { TopoImage } from '../../../models/topo-image';
import { Sector } from '../../../models/sector';
import { Area } from '../../../models/area';
import { Line } from '../../../models/line';
import { File } from '../../../models/file';
import { TopoImagesService } from '../../../services/crud/topo-images.service';
import { Title } from '@angular/platform-browser';
import { WysiwygEditorComponent } from '../../shared/components/wysiwyg-editor/wysiwyg-editor.component';
import {
  selectInstanceName,
  selectInstanceSettingsState,
} from '../../../ngrx/selectors/instance-settings.selectors';
import { waitForAuthState } from '../../../guards/wait-for-auth';
import { PageTitleService } from '../../../services/core/page-title.service';
import { filesMatchingAccept } from '../../shared/forms/controls/file-drop-zone/file-drop';
import { FileDropZoneComponent } from '../../shared/forms/controls/file-drop-zone/file-drop-zone.component';
import { SingleImageUploadComponent } from '../../shared/forms/controls/single-image-upload/single-image-upload.component';
import { ControlGroupDirective } from '../../shared/forms/control-group.directive';
import { FormControlDirective } from '../../shared/forms/form-control.directive';
import { IfErrorDirective } from '../../shared/forms/if-error.directive';
import { CoordinatesComponent } from '../../shared/forms/controls/coordinates/coordinates.component';
import { CoordinatesReferenceMarker } from '../../shared/forms/controls/coordinates/coordinates-reference-marker';
import { topoImageReferenceMarkers } from './topo-image-reference-markers';
import { MoveObjectDialogComponent } from '../../shared/components/move-object-dialog/move-object-dialog.component';
import { HasPermissionDirective } from '../../shared/directives/has-permission.directive';
import { AreasService } from '../../../services/crud/areas.service';
import { UploadService } from '../../../services/crud/upload.service';
import { ApiService } from '../../../services/core/api.service';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmProgress, HlmProgressIndicator } from '@spartan-ng/helm/progress';
import { HlmSeparator } from '@spartan-ng/helm/separator';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { LoadingButtonComponent } from '../../shared/components/loading-button/loading-button.component';
import {
  lucideArrowLeftRight,
  lucideBan,
  lucideSave,
  lucideUpload,
} from '@ng-icons/lucide';

/**
 * Component for uploading topo images.
 */
@Component({
  selector: 'lc-topo-image-form',
  templateUrl: './topo-image-form.component.html',
  styleUrls: ['./topo-image-form.component.scss'],
  imports: [
    LoadingButtonComponent,
    TranslocoDirective,
    TranslocoPipe,
    ReactiveFormsModule,
    SingleImageUploadComponent,
    FileDropZoneComponent,
    FormDirective,
    ControlGroupDirective,
    FormControlDirective,
    IfErrorDirective,
    WysiwygEditorComponent,
    CoordinatesComponent,
    MoveObjectDialogComponent,
    HasPermissionDirective,
    HlmButton,
    HlmInput,
    HlmProgress,
    HlmProgressIndicator,
    HlmSeparator,
    NgIcon,
    LoadErrorComponent,
  ],
  providers: [
    { provide: TRANSLOCO_SCOPE, useValue: 'topoImage' },
    provideIcons({
      lucideArrowLeftRight,
      lucideBan,
      lucideSave,
      lucideUpload,
    }),
  ],
})
export class TopoImageFormComponent implements OnInit {
  @ViewChild(FormDirective) formDirective: FormDirective;
  @ViewChildren(CoordinatesComponent)
  coordinateFields: QueryList<CoordinatesComponent>;
  @ViewChild('moveDialog') moveDialog: MoveObjectDialogComponent;

  public topoImageForm: FormGroup;
  public loadingState = signal(LoadingState.DEFAULT);
  /** The topo image to edit could not be loaded. */
  public loadFailed = signal(false);
  public loadingStates = LoadingState;
  public topoImage: TopoImage;
  public editMode = false;
  public uploadUrl: string;
  public maxImageSize: number;
  public showProgressBar = signal(false);
  public progress = signal<number | null>(null);
  public progressMode = signal<'determinate' | 'indeterminate'>('determinate');
  public imagesTouched = false;
  public viewerIsModerator = signal(false);
  /** Other placed topo images in this area, loaded after the form is shown. */
  public readonly areaReferenceMarkers = signal<CoordinatesReferenceMarker[]>(
    [],
  );

  private cragSlug: string;
  private sectorSlug: string;
  private areaSlug: string;

  private fb = inject(FormBuilder);
  private store = inject(Store);
  private route = inject(ActivatedRoute);
  private title = inject(Title);
  private translocoService = inject(TranslocoService);
  private router = inject(Router);
  private topoImagesService = inject(TopoImagesService);
  private areasService = inject(AreasService);
  private uploadService = inject(UploadService);
  private pageTitleService = inject(PageTitleService);
  private api = inject(ApiService);
  private destroyRef = inject(DestroyRef);
  private parentArea: Area;
  private areaTopoImages: TopoImage[] = [];

  /**
   * Builds the form on component initialization.
   */
  ngOnInit() {
    waitForAuthState(this.store).subscribe((auth) => {
      this.viewerIsModerator.set(!!auth.user?.moderator);
    });
    this.cragSlug = this.route.snapshot.paramMap.get('crag-slug');
    this.sectorSlug = this.route.snapshot.paramMap.get('sector-slug');
    this.areaSlug = this.route.snapshot.paramMap.get('area-slug');
    this.loadAreaTopoImages();
    const imageId = this.route.snapshot.paramMap.get('image-id');
    if (imageId) {
      this.editMode = true;
      this.buildEditForm();
      this.setPageTitle();
      this.topoImageForm.disable();
      this.loadTopoImage();
      this.store
        .select(selectInstanceName)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((instanceName) => {
          this.title.setTitle(
            `${this.translocoService.translate(marker('editTopoImageBrowserTitle'))} - ${instanceName}`,
          );
        });
    } else {
      this.buildCreateForm();
      this.uploadUrl = this.api.uploader.uploadFile();
      this.store
        .select(selectInstanceSettingsState)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((settings) => {
          this.maxImageSize = settings?.maxImageSize * 1048576;
        });
      this.setPageTitle();
      this.store
        .select(selectInstanceName)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((instanceName) => {
          this.title.setTitle(
            `${this.translocoService.translate(marker('addTopoImageBrowserTitle'))} - ${instanceName}`,
          );
        });
      this.loadingState.set(LoadingState.DEFAULT);
    }
  }

  /**
   * Loads the topo image to edit. Also the retry of the load-error state.
   */
  loadTopoImage() {
    this.loadFailed.set(false);
    forkJoin([
      this.topoImagesService
        .getTopoImage(this.route.snapshot.paramMap.get('image-id'))
        .pipe(
          catchError((e) => {
            if (e.status === 404) {
              this.router.navigate(['/not-found']);
              return EMPTY;
            }
            return this.failLoad(e);
          }),
        ),
      this.areasService
        .getArea(this.areaSlug)
        .pipe(catchError((e) => this.failLoad(e))),
      waitForAuthState(this.store),
    ]).subscribe(([topoImage, area, auth]) => {
      this.viewerIsModerator.set(!!auth.user?.moderator);
      const ownsDraft =
        topoImage.publicationStatus === 'draft' &&
        topoImage.createdById === auth.user?.id;
      if (topoImage.publicationStatus === 'draft' && !ownsDraft) {
        if (this.viewerIsModerator()) {
          this.router.navigate(['/suggestions'], {
            queryParams: { topoImage: topoImage.id },
          });
          return;
        }
        this.router.navigate(['']);
        return;
      }
      if (
        !this.viewerIsModerator() &&
        topoImage.publicationStatus !== 'draft'
      ) {
        this.router.navigate(['']);
        return;
      }
      this.topoImage = topoImage;
      this.parentArea = area;
      this.publishReferenceMarkers();
      this.setFormValue();
      this.loadingState.set(LoadingState.DEFAULT);
    });
  }

  /**
   * Shows the load-error state. An ended session (401) is left to the auth
   * flow; any other error is passed on, so it is still reported.
   */
  private failLoad(e: { status?: number }): Observable<never> {
    this.loadFailed.set(true);
    return e.status === 401 ? EMPTY : throwError(() => e);
  }

  /**
   * Loads sibling topo images without blocking the form.
   * Markers appear on the coordinate map once the list returns.
   */
  private loadAreaTopoImages() {
    if (!this.areaSlug) {
      return;
    }
    this.topoImagesService
      .getTopoImages(this.areaSlug)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (images) => {
          this.areaTopoImages = images;
          this.publishReferenceMarkers();
        },
        error: () => {
          this.areaTopoImages = [];
          this.publishReferenceMarkers();
        },
      });
  }

  private publishReferenceMarkers() {
    this.areaReferenceMarkers.set(
      topoImageReferenceMarkers(this.areaTopoImages, this.topoImage?.id),
    );
  }

  /** t(topoImage.topoImageForm.editTopoImageTitle, topoImage.topoImageForm.addTopoImageTitle) */
  private setPageTitle(): void {
    this.pageTitleService.setTitle(
      this.translocoService.translate(
        this.editMode
          ? 'topoImage.topoImageForm.editTopoImageTitle'
          : 'topoImage.topoImageForm.addTopoImageTitle',
      ),
    );
  }

  get images(): FormArray {
    return this.topoImageForm?.get('images') as FormArray;
  }

  get hasUploadedImages(): boolean {
    return this.images?.length > 0;
  }

  get coordinatesBusy(): boolean {
    return (
      this.coordinateFields?.some((field) => field.positionLoading()) ?? false
    );
  }

  /**
   * Builds the single-image edit form.
   */
  private buildEditForm() {
    this.topoImageForm = this.fb.group({
      image: [null, [Validators.required]],
      coordinates: [null],
      title: [null, [Validators.maxLength(120)]],
      description: [null],
    });
  }

  /**
   * Builds the create form. Detail fields are added per uploaded image.
   */
  private buildCreateForm() {
    this.topoImageForm = this.fb.group({
      images: this.fb.array([]),
    });
  }

  private setFormValue() {
    this.topoImageForm.enable();
    this.topoImageForm.patchValue({
      title: this.topoImage.title,
      description: this.topoImage.description,
      coordinates: this.topoImage.mapMarker?.coordinates ?? null,
      image: this.topoImage.image,
    });
    this.topoImageForm.get('image').disable();
  }

  /**
   * Appends one detail form for each file in a completed upload.
   */
  onTopoFilesSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    this.addTopoFiles(files);
  }

  addTopoFiles(files: globalThis.File[]) {
    const accepted = filesMatchingAccept(
      files,
      'image/jpeg,image/png,image/gif,image/bmp',
      true,
    ).filter((file) => file.size <= this.maxImageSize);
    if (!accepted.length) {
      return;
    }
    this.uploadSequentially(accepted, 0);
  }

  private uploadSequentially(files: globalThis.File[], index: number) {
    if (index >= files.length) {
      this.showProgressBar.set(false);
      return;
    }
    this.startProgress();
    this.uploadService.uploadFileWithProgress(files[index]).subscribe({
      next: (progress) => {
        if (progress.total) {
          this.setProgress({
            progress: Math.round((progress.loaded / progress.total) * 100),
          });
        }
        if (progress.file) {
          this.addImageGroup(progress.file);
        }
      },
      // A failed file must not keep the files after it from being uploaded.
      error: () => this.uploadSequentially(files, index + 1),
      complete: () => this.uploadSequentially(files, index + 1),
    });
  }

  startProgress() {
    this.showProgressBar.set(true);
    this.progress.set(0);
    this.progressMode.set('determinate');
  }

  setProgress(event: { progress: number }) {
    this.progress.set(event.progress);
    if (event.progress === 100) {
      this.progressMode.set('indeterminate');
      this.progress.set(null);
    }
  }

  private addImageGroup(file: File) {
    const group = this.fb.group({
      image: [file, [Validators.required]],
      coordinates: [null],
      title: [null, [Validators.maxLength(120)]],
      description: [null],
    });
    const imageControl = group.get('image');
    const subscription = imageControl.valueChanges.subscribe((value) => {
      if (value) {
        return;
      }
      subscription.unsubscribe();
      const index = this.images.controls.indexOf(group);
      if (index >= 0) {
        this.images.removeAt(index);
      }
    });
    this.images.push(group);
  }

  /**
   * Cancels the form.
   */
  cancel() {
    this.router.navigate([
      '/topo',
      this.cragSlug,
      this.sectorSlug,
      this.areaSlug,
      'topo-images',
    ]);
  }

  /**
   * Saves the topo image and navigates to the topo image list.
   */
  public saveTopoImage() {
    if (this.editMode) {
      this.saveEditedTopoImage();
      return;
    }
    this.saveCreatedTopoImages();
  }

  private saveEditedTopoImage() {
    if (this.topoImageForm.invalid) {
      this.formDirective.markAsTouched();
      return;
    }
    this.loadingState.set(LoadingState.LOADING);
    const topoImage = this.topoImageFromGroup(this.topoImageForm);
    topoImage.id = this.topoImage.id;
    this.uploadService
      .saveFileFocusIfChanged(topoImage.image)
      .pipe(switchMap(() => this.topoImagesService.updateTopoImage(topoImage)))
      .subscribe({
        next: () => {
          this.store.dispatch(toastNotification('TOPO_IMAGE_UPDATED'));
          this.router.navigate([
            '/topo',
            this.cragSlug,
            this.sectorSlug,
            this.areaSlug,
            'topo-images',
          ]);
          this.loadingState.set(LoadingState.DEFAULT);
        },
        error: () => {
          this.loadingState.set(LoadingState.DEFAULT);
        },
      });
  }

  private saveCreatedTopoImages() {
    this.imagesTouched = true;
    if (this.images.length === 0 || this.topoImageForm.invalid) {
      this.formDirective.markAsTouched();
      return;
    }
    this.loadingState.set(LoadingState.LOADING);
    const groups = [...this.images.controls] as FormGroup[];
    from(groups)
      .pipe(
        concatMap((group) =>
          this.createTopoImage(group).pipe(
            tap(() => {
              const index = this.images.controls.indexOf(group);
              if (index >= 0) {
                this.images.removeAt(index);
              }
            }),
          ),
        ),
        toArray(),
      )
      .subscribe({
        next: (saved) => {
          this.store.dispatch(
            toastNotification(
              saved.length === 1 ? 'TOPO_IMAGE_ADDED' : 'TOPO_IMAGES_ADDED',
            ),
          );
          this.router.navigate([
            '/topo',
            this.cragSlug,
            this.sectorSlug,
            this.areaSlug,
            'topo-images',
          ]);
          this.loadingState.set(LoadingState.DEFAULT);
        },
        error: () => {
          this.loadingState.set(LoadingState.DEFAULT);
        },
      });
  }

  private createTopoImage(group: FormGroup) {
    const topoImage = this.topoImageFromGroup(group);
    return this.uploadService
      .saveFileFocusIfChanged(topoImage.image)
      .pipe(
        switchMap(() =>
          this.topoImagesService.addTopoImage(topoImage, this.areaSlug),
        ),
      );
  }

  private topoImageFromGroup(group: FormGroup): TopoImage {
    const topoImage = new TopoImage();
    topoImage.image = group.get('image').value;
    topoImage.title = group.get('title').value;
    topoImage.description = group.get('description').value;
    topoImage.mapMarker = this.mapMarkerFor(group.get('coordinates').value);
    return topoImage;
  }

  private mapMarkerFor(coordinates: Coordinates | null): MapMarker | null {
    if (!coordinates) {
      return null;
    }
    const marker = new MapMarker();
    marker.id = this.topoImage?.mapMarker?.id;
    marker.coordinates = coordinates;
    marker.type = MapMarkerType.TOPO_IMAGE;
    marker.name = null;
    marker.description = null;
    return marker;
  }

  openMoveDialog() {
    this.moveDialog.open(this.topoImage, this.parentArea.id);
  }

  onObjectMoved(obj: TopoImage | Sector | Area | Line) {
    const movedImage = obj as TopoImage;
    this.router.navigate([movedImage.area.routerLink, 'topo-images']);
  }
}
