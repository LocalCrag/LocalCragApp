import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  EventEmitter,
  inject,
  Input,
  OnChanges,
  OnInit,
  Output,
  SimpleChanges,
  ViewChild,
  signal,
} from '@angular/core';
import {
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import {
  TRANSLOCO_SCOPE,
  TranslocoDirective,
  TranslocoPipe,
  TranslocoService,
} from '@jsverse/transloco';
import { WysiwygEditorComponent } from '../../shared/components/wysiwyg-editor/wysiwyg-editor.component';
import { CoordinatesComponent } from '../../shared/forms/controls/coordinates/coordinates.component';
import {
  MAP_MARKER_TYPES,
  MapMarkerType,
} from '../../../enums/map-marker-type';
import { FormDirective } from '../../shared/forms/form.directive';
import { MapMarker } from '../../../models/map-marker';
import { MapsService } from '../../../services/crud/maps.service';
import { ApiQueryParams } from '../../../utility/http/query-params';
import { take } from 'rxjs/operators';
import { CoordinatesReferenceMarker } from '../../shared/forms/controls/coordinates/coordinates-reference-marker';
import {
  MarkerFeatureProperties,
  markerFormReferenceMarkers,
} from './marker-reference-markers';

import { ControlGroupDirective } from '../../shared/forms/control-group.directive';
import { FormControlDirective } from '../../shared/forms/form-control.directive';
import { IfErrorDirective } from '../../shared/forms/if-error.directive';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmSelectImports } from '@spartan-ng/helm/select';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { Store } from '@ngrx/store';
import { selectGymMode } from '../../../ngrx/selectors/instance-settings.selectors';

@Component({
  selector: 'lc-map-marker-config-dialog',
  imports: [
    ReactiveFormsModule,
    TranslocoDirective,
    TranslocoPipe,
    WysiwygEditorComponent,
    CoordinatesComponent,
    FormDirective,
    ControlGroupDirective,
    FormControlDirective,
    IfErrorDirective,
    HlmButton,
    ...HlmSelectImports,
    HlmInput,
    ...HlmDialogImports,
  ],
  templateUrl: './map-marker-config-dialog.component.html',
  styleUrl: './map-marker-config-dialog.component.scss',
  providers: [{ provide: TRANSLOCO_SCOPE, useValue: 'maps' }],
})
export class MapMarkerConfigDialogComponent implements OnInit, OnChanges {
  @ViewChild(FormDirective) formDirective: FormDirective;
  @ViewChild(HlmDialog) private dialogHost?: HlmDialog;

  @Output() newMarker = new EventEmitter<MapMarker>();

  @Input() disabledMarkerTypes: MapMarkerType[] = [];
  @Input() existingMarkers: MapMarker[] = [];
  @Input() defaultMarkerType: MapMarkerType = null;
  /**
   * Which markers to draw faded on the coordinate map.
   * `null` draws only the points already on this form.
   * `{ 'crag-id' }` is that crag's other points, `{ 'sector-id' }` that sector's,
   * `{ 'area-id' }` that area's.
   */
  @Input() markerQuery: ApiQueryParams | null = null;

  public types = signal<MapMarkerType[]>([]);
  public readonly referenceMarkers = signal<CoordinatesReferenceMarker[]>([]);
  public mapMarkerForm: FormGroup;
  public isOpen = signal(false);
  public marker = signal<MapMarker | undefined>(undefined);
  public nameAndDescriptionHidden = signal(false);
  /** Set when saving was refused because no coordinates were entered. */
  public coordinatesMissing = signal(false);

  private destroyRef = inject(DestroyRef);
  private fb = inject(FormBuilder);
  private transloco = inject(TranslocoService);
  private store = inject(Store);
  private mapsService = inject(MapsService);
  private cdr = inject(ChangeDetectorRef);
  private gymMode = false;
  private loadedFeatures: {
    geometry: { coordinates: number[] };
    properties?: (MarkerFeatureProperties & Record<string, unknown>) | null;
  }[] = [];
  private loadedQueryKey: string | null = null;
  private loadRequest = 0;
  /** True while the dialog edits a marker it created itself, which is not in the list yet. */
  private isNewMarker = false;

  typeLabel = (type: string | null): string =>
    type ? this.transloco.translate(`markerList.${type}`, {}, 'maps') : '';

  ngOnInit() {
    this.buildForm();
    this.store
      .select(selectGymMode)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((gymMode) => {
        this.gymMode = gymMode;
        this.setTypes();
        if (this.isOpen()) {
          this.publishReferenceMarkers();
        }
      });
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes.existingMarkers) {
      this.setTypes();
      if (this.isOpen()) {
        this.publishReferenceMarkers();
      }
    }
    if (changes.markerQuery && this.isOpen()) {
      this.loadReferenceMarkers(false);
    }
  }

  private setTypes() {
    const disabled = new Set(this.disabledMarkerTypes);
    if (this.gymMode) {
      disabled.add(MapMarkerType.PARKING);
      disabled.add(MapMarkerType.ACCESS_POINT);
    }
    this.types.set(
      MAP_MARKER_TYPES.filter((type) => !disabled.has(type)).filter(
        (type) => !this.disabledToPreventTypeDuplicates(type),
      ),
    );
  }

  private buildForm() {
    this.mapMarkerForm = this.fb.group({
      name: ['', [Validators.maxLength(120)]],
      description: [''],
      coordinates: [null],
      type: [null, [Validators.required]],
    });
    const baseTypes = [
      MapMarkerType.AREA,
      MapMarkerType.SECTOR,
      MapMarkerType.CRAG,
      MapMarkerType.TOPO_IMAGE,
    ];
    this.mapMarkerForm
      .get('type')
      .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.nameAndDescriptionHidden.set(
          baseTypes.includes(this.mapMarkerForm.get('type').value),
        );
        if (this.nameAndDescriptionHidden()) {
          this.mapMarkerForm.get('name').reset();
          this.mapMarkerForm.get('description').reset();
        }
      });
    this.mapMarkerForm
      .get('coordinates')
      .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((coordinates) => {
        if (coordinates) {
          this.coordinatesMissing.set(false);
        }
      });
  }

  private setFormValue() {
    const marker = this.marker();
    if (!marker) {
      return;
    }
    this.mapMarkerForm.enable();
    this.mapMarkerForm.patchValue({
      name: marker.name,
      description: marker.description,
      coordinates: marker.coordinates,
      type: marker.type,
    });
  }

  public open(marker?: MapMarker) {
    this.isNewMarker = !marker;
    if (!marker) {
      marker = new MapMarker();
      // Leave the type open when the default one is already taken.
      marker.type = this.typeTakenByOtherMarker(this.defaultMarkerType, marker)
        ? null
        : this.defaultMarkerType;
    }
    this.marker.set(marker);
    this.coordinatesMissing.set(false);
    this.setFormValue();
    this.isOpen.set(true);
    this.setTypes();
    this.loadReferenceMarkers(true);
  }

  public close() {
    this.isOpen.set(false);
    // The controlled `state` binding does not dismiss the overlay on its own.
    this.dialogHost?.close();
  }

  public save() {
    // The coordinates control replaces the validators of its form control,
    // so the required check cannot be a validator on the form.
    const coordinates = this.mapMarkerForm.get('coordinates');
    this.coordinatesMissing.set(coordinates.valid && !coordinates.value);
    if (this.mapMarkerForm.valid && coordinates.value) {
      const marker = this.marker();
      marker.name = this.mapMarkerForm.get('name').value || null;
      marker.description = this.mapMarkerForm.get('description').value || null;
      marker.coordinates = this.mapMarkerForm.get('coordinates').value;
      marker.type = this.mapMarkerForm.get('type').value;
      // A marker without an id can already be in the list: added earlier, not saved yet.
      if (this.isNewMarker) {
        this.isNewMarker = false;
        this.newMarker.emit(marker);
      }
      this.close();
    } else {
      this.mapMarkerForm.markAllAsTouched();
    }
  }

  /**
   * Loads the other points on this object when the dialog opens.
   */
  private loadReferenceMarkers(republishIfCached: boolean) {
    const key =
      this.markerQuery === null ? null : JSON.stringify(this.markerQuery);
    if (key === null) {
      this.loadedFeatures = [];
      this.loadedQueryKey = null;
      this.publishReferenceMarkers();
      return;
    }
    if (this.loadedQueryKey === key) {
      if (republishIfCached) {
        this.publishReferenceMarkers();
      }
      return;
    }
    const request = ++this.loadRequest;
    this.mapsService
      .getMarkersGeoJSON(this.markerQuery ?? {})
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (collection) => {
          if (request !== this.loadRequest) {
            return;
          }
          this.loadedQueryKey = key;
          this.loadedFeatures = collection.features;
          this.publishReferenceMarkers();
        },
        error: () => {
          if (request !== this.loadRequest) {
            return;
          }
          this.loadedFeatures = [];
          this.publishReferenceMarkers();
        },
      });
  }

  private publishReferenceMarkers() {
    this.referenceMarkers.set(
      markerFormReferenceMarkers({
        features: this.loadedFeatures,
        localMarkers: this.existingMarkers,
        editing: this.marker(),
        gymMode: this.gymMode,
        labelForType: (type) =>
          this.transloco.translate(`markerList.${type}`, {}, 'maps'),
      }),
    );
    // The dialog body is portaled, so a signal write alone does not refresh it.
    this.cdr.detectChanges();
  }

  /**
   * There can only be one marker of types CRAG, SECTOR and AREA for a single parent entity.
   */
  public disabledToPreventTypeDuplicates(type: MapMarkerType): boolean {
    return this.typeTakenByOtherMarker(type, this.marker());
  }

  /**
   * The marker in the dialog keeps its own type. A new marker is not in the list yet,
   * so every restricted type that is in use is taken for it.
   */
  private typeTakenByOtherMarker(
    type: MapMarkerType,
    editedMarker: MapMarker | undefined,
  ): boolean {
    const restrictedTypes = [
      MapMarkerType.CRAG,
      MapMarkerType.SECTOR,
      MapMarkerType.AREA,
    ];
    if (!restrictedTypes.includes(type)) {
      return false;
    }
    return this.existingMarkers.some(
      (marker) => marker !== editedMarker && marker.type === type,
    );
  }
}
