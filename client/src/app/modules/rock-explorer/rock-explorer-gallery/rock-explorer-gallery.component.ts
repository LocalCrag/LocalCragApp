import {
  Component,
  DestroyRef,
  EventEmitter,
  HostListener,
  inject,
  Input,
  OnChanges,
  OnInit,
  Output,
  SimpleChanges,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { Store } from '@ngrx/store';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { forkJoin, of } from 'rxjs';
import { catchError, filter, take } from 'rxjs/operators';
import { Feature } from 'geojson';
import { Coordinates } from '../../../interfaces/coordinates.interface';
import { GalleryImage } from '../../../models/gallery-image';
import { File as LcFile } from '../../../models/file';
import { getObjectType, ObjectType } from '../../../models/object';
import { RockExplorerFeature } from '../../../models/rock-explorer-feature';
import { Tag } from '../../../models/tag';
import { User } from '../../../models/user';
import { LoadingState } from '../../../enums/loading-state';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { selectCurrentUser } from '../../../ngrx/selectors/auth.selectors';
import { GalleryService } from '../../../services/crud/gallery.service';
import { ApiQueryParams } from '../../../utility/http/query-params';
import {
  beginPaginatedPageLoad,
  completePaginatedPageLoad,
  failPaginatedPageLoad,
  loadFirstPaginatedPage,
  PaginatedListView,
} from '../../../utility/paginated-list';
import { GalleryImageSkeletonComponent } from '../../gallery/gallery-image-skeleton/gallery-image-skeleton.component';
import { CoordinatesComponent } from '../../shared/forms/controls/coordinates/coordinates.component';
import { MultiImageUploadComponent } from '../../shared/forms/controls/multi-image-upload/multi-image-upload.component';
import { toast } from '@spartan-ng/brain/sonner';
import { MenuItem } from '../../shared/models/menu-item';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmAlert, HlmAlertDescription } from '@spartan-ng/helm/alert';
import { HlmTextarea } from '@spartan-ng/helm/textarea';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { NgIcon } from '@ng-icons/core';
import { provideIcons } from '@ng-icons/core';
import {
  lucideCheck,
  lucideChevronLeft,
  lucideChevronRight,
  lucideEye,
  lucideInfo,
  lucideMapPin,
  lucideMessageSquare,
  lucidePencil,
  lucideTrash2,
  lucideX,
} from '@ng-icons/lucide';
import { lucideNameFromPrimeIcon } from '../../shared/utils/prime-icon';

import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { isNetworkConnectivityError } from '../../../utility/sentry-network-error';

@Component({
  selector: 'lc-rock-explorer-gallery',
  imports: [
    ...HlmDropdownMenuImports,
    FormsModule,
    ReactiveFormsModule,
    MultiImageUploadComponent,
    GalleryImageSkeletonComponent,
    CoordinatesComponent,
    TranslocoDirective,
    HlmButton,
    HlmAlert,
    HlmAlertDescription,
    HlmTextarea,
    ...HlmDialogImports,
    NgIcon,
    LoadErrorComponent,
  ],
  providers: [
    provideIcons({
      lucideCheck,
      lucideChevronLeft,
      lucideChevronRight,
      lucideEye,
      lucideInfo,
      lucideMapPin,
      lucideMessageSquare,
      lucidePencil,
      lucideTrash2,
      lucideX,
    }),
  ],
  templateUrl: './rock-explorer-gallery.component.html',
  styleUrl: './rock-explorer-gallery.component.scss',
})
export class RockExplorerGalleryComponent
  implements OnInit, OnChanges, PaginatedListView
{
  private confirmDialog = inject(ConfirmDialogService);
  readonly menuIcon = lucideNameFromPrimeIcon;

  @Input({ required: true }) object!: RockExplorerFeature;
  /** When false, omit the section heading (e.g. inside a tab). */
  @Input() showHeading = true;
  @Output() imagesChanged = new EventEmitter<void>();
  @Output() countChange = new EventEmitter<number>();
  @Output() editModeChange = new EventEmitter<boolean>();
  /** True while waiting for a map click to geotag an image. */
  @Output() mapPickChange = new EventEmitter<boolean>();
  /** Fired when local GPS values change (map pick or form) for live map dots. */
  @Output() coordinatesPreviewChange = new EventEmitter<void>();
  /** Fired after a gallery page load so the map can sync image GPS dots. */
  @Output() imagesLoaded = new EventEmitter<void>();
  /** Fly the map to an image's existing coordinates. */
  @Output() focusCoordinates = new EventEmitter<Coordinates>();

  public images = signal<GalleryImage[]>([]);
  public loadingStates = LoadingState;
  public uploading = signal(false);
  public editMode = signal(false);

  /** Written by the paginated-list helpers; the setters notify the template. */
  private readonly loadingState = signal(LoadingState.DEFAULT);
  private readonly pageIndex = signal(0);
  private readonly morePages = signal(true);
  /** Written by the paginated-list helpers: the first page failed to load. */
  private readonly firstPageFailedState = signal(false);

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
  /** Image currently waiting for a map click to set GPS. */
  public pickingImageId = signal<string | null>(null);
  public galleryVisible = signal(false);
  public activeIndex = signal(0);
  public saving = signal(false);
  public loggedInUser = signal<User | null>(null);
  public gpsMenuItems: MenuItem[] = [];
  public coordinatesDialogVisible = false;
  public coordinatesDialogValue: Coordinates | null = null;
  public uploadForm = inject(FormBuilder).group({
    images: [[] as LcFile[]],
  });

  private coordinatesDialogImage: GalleryImage | null = null;
  private descriptionSnapshot = new Map<string, string | null>();
  private coordinatesSnapshot = new Map<string, Coordinates | null>();
  /** Stable object refs for ngModel so change detection does not retrigger CVAs. */
  private coordinatesViewCache = new Map<string, Coordinates | null>();
  private destroyRef = inject(DestroyRef);
  private galleryService = inject(GalleryService);
  private store = inject(Store);
  private transloco = inject(TranslocoService);
  ngOnInit(): void {
    this.store
      .select(selectCurrentUser)
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe((user) => {
        this.loggedInUser.set(user);
      });

    // Browse uploads raw files; attach each as a gallery image automatically.
    this.uploadForm
      .get('images')!
      .valueChanges.pipe(
        filter(
          (files): files is LcFile[] =>
            Array.isArray(files) && files.length > 0 && !this.uploading(),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((files) => this.uploadImages(files));
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['object'] || !this.object?.id) {
      return;
    }
    this.editMode.set(false);
    this.galleryVisible.set(false);
    this.saving.set(false);
    this.cancelMapPick();
    this.descriptionSnapshot.clear();
    this.coordinatesSnapshot.clear();
    this.coordinatesViewCache.clear();
    this.uploadForm.reset({ images: [] }, { emitEvent: false });
    this.countChange.emit(0);
    this.loadFirstPage();
  }

  setEditMode(enabled: boolean): void {
    this.editMode.set(enabled);
    if (enabled) {
      this.galleryVisible.set(false);
      this.snapshotEditState();
    } else {
      this.cancelMapPick();
      this.closeCoordinatesDialog();
      this.descriptionSnapshot.clear();
      this.coordinatesSnapshot.clear();
      this.coordinatesViewCache.clear();
    }
    this.editModeChange.emit(enabled);
  }

  cancelEdit(): void {
    for (const image of this.images()) {
      if (this.descriptionSnapshot.has(image.id)) {
        image.description = this.descriptionSnapshot.get(image.id) ?? null;
      }
      if (this.coordinatesSnapshot.has(image.id) && image.image) {
        this.setImageCoordinates(
          image,
          this.coordinatesSnapshot.get(image.id) ?? null,
        );
      }
    }
    this.setEditMode(false);
  }

  saveAll(): void {
    if (this.saving()) {
      return;
    }
    const dirty = this.images().filter((image) => this.isImageDirty(image));
    if (dirty.length === 0) {
      this.setEditMode(false);
      return;
    }
    this.saving.set(true);
    const gpsChanged = dirty.some((image) => this.isCoordinatesDirty(image));
    forkJoin(
      dirty.map((image) => {
        const payload = new GalleryImage();
        payload.id = image.id;
        payload.description = image.description ?? null;
        payload.lat = image.lat ?? null;
        payload.lng = image.lng ?? null;
        payload.tags = image.tags;
        payload.image = image.image;
        return this.galleryService
          .updateGalleryImage(payload)
          .pipe(catchError(() => of(null)));
      }),
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (results) => {
          const failed = results.filter((r) => r == null).length;
          results.forEach((updated, index) => {
            if (updated) {
              dirty[index].description = updated.description;
              dirty[index].lat = updated.lat;
              dirty[index].lng = updated.lng;
            }
          });
          this.saving.set(false);
          if (failed > 0) {
            toast.error(
              this.transloco.translate(marker('rockExplorer.imageSaveError')),
            );
            return;
          }
          this.store.dispatch(toastNotification('GALLERY_IMAGE_UPDATED'));
          this.setEditMode(false);
          // Sync map dots from local gallery state before any background refetch.
          this.coordinatesPreviewChange.emit();
          if (gpsChanged) {
            this.imagesChanged.emit();
          }
        },
        error: () => {
          this.saving.set(false);
          toast.error(
            this.transloco.translate(marker('rockExplorer.imageSaveError')),
          );
        },
      });
  }

  openGallery(index: number): void {
    if (this.editMode()) {
      return;
    }
    this.activeIndex.set(index);
    this.galleryVisible.set(true);
  }

  openGalleryById(galleryImageId: string): boolean {
    if (this.editMode()) {
      return false;
    }
    const index = this.images().findIndex(
      (image) => image.id === galleryImageId,
    );
    if (index < 0) {
      return false;
    }
    this.openGallery(index);
    return true;
  }

  @HostListener('document:keydown', ['$event'])
  onGalleryKeydown(event: KeyboardEvent): void {
    if (!this.galleryVisible() || this.editMode()) {
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      this.galleryVisible.set(false);
      return;
    }
    if (this.images().length === 0) {
      return;
    }
    if (event.key === 'ArrowRight') {
      this.stepGallery(1, event);
      return;
    }
    if (event.key === 'ArrowLeft') {
      this.stepGallery(-1, event);
    }
  }

  stepGallery(delta: number, event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    const count = this.images().length;
    if (count < 1) {
      return;
    }
    this.activeIndex.set((this.activeIndex() + delta + count) % count);
  }

  getImageCoordinates(image: GalleryImage): Coordinates | null {
    const lat = image.lat;
    const lng = image.lng;
    if (lat == null || lng == null) {
      return null;
    }
    const cached = this.coordinatesViewCache.get(image.id);
    if (cached && cached.lat === lat && cached.lng === lng) {
      return cached;
    }
    const next = { lat, lng };
    this.coordinatesViewCache.set(image.id, next);
    return next;
  }

  setImageCoordinates(
    image: GalleryImage,
    coordinates: Coordinates | null,
  ): void {
    const nextLat = coordinates?.lat ?? null;
    const nextLng = coordinates?.lng ?? null;
    if (image.lat === nextLat && image.lng === nextLng) {
      return;
    }
    image.lat = nextLat;
    image.lng = nextLng;
    if (nextLat == null || nextLng == null) {
      this.coordinatesViewCache.set(image.id, null);
    } else {
      this.coordinatesViewCache.set(image.id, { lat: nextLat, lng: nextLng });
    }
    this.coordinatesPreviewChange.emit();
  }

  toggleMapPick(image: GalleryImage): void {
    if (!image?.id || this.saving()) {
      return;
    }
    if (this.pickingImageId() === image.id) {
      this.cancelMapPick();
      return;
    }
    this.pickingImageId.set(image.id);
    this.mapPickChange.emit(true);
  }

  gpsButtonSeverity(
    image: GalleryImage,
  ): 'default' | 'secondary' | 'destructive' {
    if (this.pickingImageId() === image.id) {
      return 'destructive';
    }
    return this.getImageCoordinates(image) ? 'default' : 'secondary';
  }

  openGpsMenu(event: Event, image: GalleryImage): void {
    event.preventDefault();
    event.stopPropagation();
    this.gpsMenuItems = this.buildGpsMenuItems(image);
  }

  openCoordinatesDialog(image: GalleryImage): void {
    this.coordinatesDialogImage = image;
    this.coordinatesDialogValue = this.cloneCoordinates(
      this.getImageCoordinates(image),
    );
    this.coordinatesDialogVisible = true;
  }

  closeCoordinatesDialog(): void {
    this.coordinatesDialogVisible = false;
    this.coordinatesDialogImage = null;
    this.coordinatesDialogValue = null;
  }

  applyCoordinatesDialog(): void {
    if (!this.coordinatesDialogImage) {
      this.closeCoordinatesDialog();
      return;
    }
    this.setImageCoordinates(
      this.coordinatesDialogImage,
      this.coordinatesDialogValue,
    );
    this.closeCoordinatesDialog();
  }

  private buildGpsMenuItems(image: GalleryImage): MenuItem[] {
    const coordinates = this.getImageCoordinates(image);
    const items: MenuItem[] = [];
    if (this.pickingImageId() === image.id) {
      items.push({
        label: this.transloco.translate(
          marker('rockExplorer.cancelPickImageCoordinates'),
        ),
        icon: 'pi pi-times',
        command: () => this.cancelMapPick(),
      });
    } else {
      if (coordinates) {
        items.push({
          label: this.transloco.translate(
            marker('rockExplorer.imageGpsShowOnMap'),
          ),
          icon: 'pi pi-eye',
          command: () => this.focusCoordinates.emit(coordinates),
        });
      }
      items.push({
        label: this.transloco.translate(
          marker('rockExplorer.imageGpsPickOnMap'),
        ),
        icon: 'pi pi-map-marker',
        command: () => this.toggleMapPick(image),
      });
      items.push({
        label: this.transloco.translate(
          marker('rockExplorer.imageGpsEnterCoordinates'),
        ),
        icon: 'pi pi-pencil',
        command: () => this.openCoordinatesDialog(image),
      });
    }
    return items;
  }

  cancelMapPick(): void {
    if (!this.pickingImageId()) {
      return;
    }
    this.pickingImageId.set(null);
    this.mapPickChange.emit(false);
  }

  /**
   * Applies a map click to the image currently in pick mode.
   * @returns true if the click was consumed.
   */
  applyMapPick(lat: number, lng: number): boolean {
    if (!this.pickingImageId()) {
      return false;
    }
    const image = this.images().find(
      (item) => item.id === this.pickingImageId(),
    );
    if (!image) {
      this.cancelMapPick();
      return false;
    }
    this.setImageCoordinates(image, { lat, lng });
    this.cancelMapPick();
    return true;
  }

  /** Current geotagged points from local edit state (for live map preview). */
  getGeotaggedMapFeatures(): Feature[] {
    return this.images()
      .map((image) => this.toMapFeature(image))
      .filter((feature): feature is Feature => feature != null);
  }

  private toMapFeature(image: GalleryImage): Feature | null {
    const coordinates = this.getImageCoordinates(image);
    if (!coordinates || !image.image) {
      return null;
    }
    const thumbnailUrl =
      image.image.thumbnailM ||
      image.image.thumbnailS ||
      image.image.path ||
      '';
    return {
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [coordinates.lng, coordinates.lat],
      },
      properties: {
        galleryImageId: image.id,
        thumbnailUrl,
        description: image.description ?? '',
      },
    };
  }

  loadFirstPage(): void {
    loadFirstPaginatedPage(this, () => this.loadNextPage());
  }

  loadNextPage(): void {
    const page = beginPaginatedPageLoad(this, () => {
      this.images.set([]);
    });
    if (page === null) {
      return;
    }
    const params: ApiQueryParams = {
      page: this.currentPage,
      'tag-object-type': this.resolveObjectType(),
      'tag-object-id': this.object.id,
    };
    this.galleryService
      .getGalleryImages(params)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (pageResult) => {
          this.images.set([...this.images(), ...pageResult.items]);
          if (this.editMode()) {
            this.snapshotEditState();
          }
          completePaginatedPageLoad(this, pageResult.hasNext);
          this.countChange.emit(this.images().length);
          this.imagesLoaded.emit();
        },
        error: (error) => {
          failPaginatedPageLoad(this);
          if (isNetworkConnectivityError(error)) {
            // The Rock Explorer is made to be used without a connection:
            // being offline is no load error to show in the panel.
            this.firstPageFailed = false;
          }
          if (this.firstPageFailed) {
            // The panel shows the error and a retry button itself.
            return;
          }
          toast.error(
            this.transloco.translate(marker('rockExplorer.loadError')),
          );
        },
      });
  }

  uploadImages(files: LcFile[]): void {
    if (!this.object?.id || this.uploading() || files.length === 0) {
      return;
    }
    const objectType = this.resolveObjectType();
    this.uploading.set(true);
    this.uploadForm.disable({ emitEvent: false });

    forkJoin(
      files.map((file) => {
        const galleryImage = new GalleryImage();
        galleryImage.image = file;
        galleryImage.description = null;
        const tag = new Tag();
        tag.object = this.object;
        tag.objectType = objectType;
        galleryImage.tags = [tag];
        return this.galleryService
          .createGalleryImage(galleryImage)
          .pipe(catchError(() => of(null)));
      }),
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (results) => {
          const created = results.filter(
            (image): image is GalleryImage => image != null,
          );
          const failed = results.length - created.length;
          if (created.length > 0) {
            this.images.set([...created, ...this.images()]);
            for (const image of created) {
              this.descriptionSnapshot.set(image.id, image.description ?? null);
              this.coordinatesSnapshot.set(
                image.id,
                this.cloneCoordinates(this.getImageCoordinates(image)),
              );
            }
            this.countChange.emit(this.images().length);
            this.imagesChanged.emit();
            this.imagesLoaded.emit();
            toast.success(
              this.transloco.translate(
                created.length === 1
                  ? marker('rockExplorer.imageUploadSuccess')
                  : marker('rockExplorer.imageUploadSuccessPlural'),
              ),
            );
          }
          if (failed > 0) {
            toast.error(
              this.transloco.translate(marker('rockExplorer.imageUploadError')),
            );
          }
          this.uploadForm.reset({ images: [] }, { emitEvent: false });
          this.uploadForm.enable({ emitEvent: false });
          this.uploading.set(false);
        },
        error: () => {
          this.uploading.set(false);
          this.uploadForm.reset({ images: [] }, { emitEvent: false });
          this.uploadForm.enable({ emitEvent: false });
          toast.error(
            this.transloco.translate(marker('rockExplorer.imageUploadError')),
          );
        },
      });
  }

  canDeleteImage(image: GalleryImage): boolean {
    return (
      image.createdBy?.id === this.loggedInUser()?.id ||
      !!this.loggedInUser()?.moderator
    );
  }

  confirmDeleteImage(event: Event, image: GalleryImage): void {
    this.confirmDialog.open({
      message: this.transloco.translate(
        marker('rockExplorer.imageDeleteConfirm'),
      ),
      acceptLabel: this.transloco.translate(
        marker('rockExplorer.imageDeleteYes'),
      ),
      rejectLabel: this.transloco.translate(
        marker('rockExplorer.imageDeleteNo'),
      ),
      destructive: true,
      accept: () => {
        this.deleteImage(image);
      },
    });
  }

  private snapshotEditState(): void {
    this.descriptionSnapshot.clear();
    this.coordinatesSnapshot.clear();
    for (const image of this.images()) {
      this.descriptionSnapshot.set(image.id, image.description ?? null);
      this.coordinatesSnapshot.set(
        image.id,
        this.cloneCoordinates(this.getImageCoordinates(image)),
      );
    }
  }

  private isImageDirty(image: GalleryImage): boolean {
    if (!image?.id) {
      return false;
    }
    return this.isDescriptionDirty(image) || this.isCoordinatesDirty(image);
  }

  private isDescriptionDirty(image: GalleryImage): boolean {
    if (!this.descriptionSnapshot.has(image.id)) {
      return false;
    }
    const previous = this.descriptionSnapshot.get(image.id) ?? null;
    const next = image.description ?? null;
    return previous !== next;
  }

  private isCoordinatesDirty(image: GalleryImage): boolean {
    if (!this.coordinatesSnapshot.has(image.id)) {
      return false;
    }
    return !this.sameCoordinates(
      this.coordinatesSnapshot.get(image.id) ?? null,
      this.getImageCoordinates(image),
    );
  }

  private sameCoordinates(
    a: Coordinates | null,
    b: Coordinates | null,
  ): boolean {
    if (a == null && b == null) {
      return true;
    }
    if (a == null || b == null) {
      return false;
    }
    return a.lat === b.lat && a.lng === b.lng;
  }

  private cloneCoordinates(
    coordinates: Coordinates | null,
  ): Coordinates | null {
    return coordinates ? { lat: coordinates.lat, lng: coordinates.lng } : null;
  }

  private resolveObjectType(): ObjectType {
    return getObjectType(this.object);
  }

  private deleteImage(image: GalleryImage): void {
    this.galleryService
      .deleteGalleryImage(image.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.images.set(this.images().filter((i) => i.id !== image.id));
          this.descriptionSnapshot.delete(image.id);
          this.coordinatesSnapshot.delete(image.id);
          this.coordinatesViewCache.delete(image.id);
          this.countChange.emit(this.images().length);
          this.imagesChanged.emit();
          this.store.dispatch(toastNotification('GALLERY_IMAGE_DELETED'));
        },
        error: () => {
          toast.error(
            this.transloco.translate(marker('rockExplorer.imageDeleteError')),
          );
        },
      });
  }
}
