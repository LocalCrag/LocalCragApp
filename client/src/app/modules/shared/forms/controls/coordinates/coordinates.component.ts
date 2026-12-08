import {
  AfterViewInit,
  booleanAttribute,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  EnvironmentInjector,
  forwardRef,
  inject,
  Injector,
  Input,
  OnChanges,
  OnInit,
  SimpleChanges,
  ViewChild,
  signal,
} from '@angular/core';
import {
  ControlValueAccessor,
  FormBuilder,
  FormGroup,
  NG_VALUE_ACCESSOR,
  NgControl,
  ReactiveFormsModule,
} from '@angular/forms';
import { Coordinates } from '../../../../../interfaces/coordinates.interface';
import { provideIcons } from '@ng-icons/core';
import { lucideMapPin } from '@ng-icons/lucide';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { HlmAlert } from '@spartan-ng/helm/alert';
import { HlmInput } from '@spartan-ng/helm/input';
import {
  isValidLatitude,
  latValidator,
} from '../../../../../utility/validators/lat.validator';
import {
  isValidLongitude,
  lngValidator,
} from '../../../../../utility/validators/lng.validator';

import { FormDirective } from '../../form.directive';

import { ControlGroupDirective } from '../../control-group.directive';
import { FormControlDirective } from '../../form-control.directive';
import { IfErrorDirective } from '../../if-error.directive';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { LoadingButtonComponent } from '../../../components/loading-button/loading-button.component';
import { Store } from '@ngrx/store';
import { take } from 'rxjs/operators';
import { Map as MaplibreMap, Marker, type GeoJSONSource } from 'maplibre-gl';
import { selectInstanceSettingsState } from '../../../../../ngrx/selectors/instance-settings.selectors';
import {
  resolveMapBaseLayers,
  styleUrlForTopoBaseLayer,
} from '../../../../../utility/map/resolve-map-style-url';
import {
  accuracyCircleFeature,
  ringBounds,
} from '../../../../../utility/map/accuracy-circle';
import {
  GPS_PICKER_MAP_LOAD_TIMEOUT_MS,
  isUnreachableMapStyle,
  type MapStyleLoadError,
} from '../../../../../utility/map/gps-map-load';
import { CoordinatesReferenceMarker } from './coordinates-reference-marker';
import { ReferenceMarkerPreview } from './reference-marker-preview';

/** Same blue as the chosen pin, drawn faded so it stays in the background. */
const REFERENCE_MARKER_COLOR = '#1d4ed8';
const REFERENCE_MARKER_OPACITY = '0.6';

let nextMapHintId = 0;

interface GpsFix {
  lat: number;
  lng: number;
  accuracy: number;
}

interface MapPickerErrorEvent {
  sourceId?: string;
  error?: MapStyleLoadError;
}

@Component({
  selector: 'lc-coordinates',
  imports: [
    LoadingButtonComponent,
    TranslocoDirective,
    ReactiveFormsModule,
    HlmInput,
    HlmAlert,
    FormDirective,
    ControlGroupDirective,
    FormControlDirective,
    IfErrorDirective,
  ],
  templateUrl: './coordinates.component.html',
  styleUrl: './coordinates.component.scss',
  providers: [
    provideIcons({ lucideMapPin }),
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => CoordinatesComponent),
      multi: true,
    },
  ],
})
export class CoordinatesComponent
  implements OnInit, OnChanges, ControlValueAccessor, AfterViewInit
{
  /** Prefix for input element ids when multiple instances are on one page. */
  @Input() idPrefix = '';
  /** Icon-only location button, for dialogs where the labeled button wraps. */
  @Input({ transform: booleanAttribute }) compact = false;
  /**
   * Other places already on the map, such as crags, sectors, areas, and topo images.
   * Shown faded once the map is open. An empty selection still opens the map when this list is non-empty.
   */
  @Input() referenceMarkers: CoordinatesReferenceMarker[] = [];

  @ViewChild(FormDirective) formDirective: FormDirective;
  @ViewChild('pickerMap')
  private pickerMap?: ElementRef<HTMLElement>;

  public formControl: NgControl;
  public isDisabled = false;
  public coordinatesForm: FormGroup;
  public readonly positionLoading = signal(false);
  public readonly accuracy = signal<number | null>(null);
  public readonly coordinatesLoadingSuccess = signal(false);
  public readonly coordinatesLoadingError = signal(false);
  /** Map is showing. Accuracy text is the fallback when this stays false. */
  public readonly showPickerMap = signal(false);
  public readonly mapHintId = `coordinates-map-hint-${nextMapHintId++}`;

  private coordinates: Coordinates;
  private fetchFinishTime: number;
  private geoRequest = 0;
  private gpsFix: GpsFix | null = null;
  /** User dragged the marker or edited the fields; later GPS fixes must not move it. */
  private markerAdjusted = false;
  private pickerRequested = false;
  private editSuppression = 0;
  private mapStyleUrl: string | null = null;
  private writtenBeforeInit: Coordinates | undefined;
  private pickerOpenScheduled = false;
  private map: MaplibreMap | undefined;
  private marker: Marker | undefined;
  private referenceMarkersOnMap: Marker[] = [];
  private referenceMarkerKey = '';
  /** Set once the user drags, clicks, or types, so a late marker load does not zoom back out. */
  private pinMovedByUser = false;
  private mapLoaded = false;
  private receivedMapData = false;
  private mapTilesFailed = false;
  private mapLoadTimer: ReturnType<typeof setTimeout> | undefined;
  private environmentInjector = inject(EnvironmentInjector);
  private readonly referencePreview = new ReferenceMarkerPreview(
    this.environmentInjector,
  );
  private destroyRef = inject(DestroyRef);
  private fb = inject(FormBuilder);
  private inj = inject(Injector);
  private store = inject(Store);
  private cdr = inject(ChangeDetectorRef);
  private translocoService = inject(TranslocoService);

  public get latInputId(): string {
    return `${this.idPrefix}lat`;
  }

  public get lngInputId(): string {
    return `${this.idPrefix}lng`;
  }

  public get locationButtonId(): string {
    return `${this.idPrefix}get-location-button`;
  }

  private buildForm() {
    this.coordinatesForm = this.fb.group({
      lat: [null, [latValidator()]],
      lng: [null, [lngValidator()]],
    });
  }

  /**
   * Draws newly arrived reference markers. Skipped until the form exists.
   */
  ngOnChanges(changes: SimpleChanges) {
    if (!changes['referenceMarkers'] || !this.coordinatesForm) {
      return;
    }
    this.syncReferenceMarkers();
    this.queuePickerForSelection();
  }

  ngOnInit() {
    this.formControl = this.inj.get(NgControl);
    this.buildForm();
    this.applyDisabledState();
    this.coordinatesForm.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (this.editSuppression === 0) {
          this.markerAdjusted = true;
          if (this.mapLoaded) {
            this.pinMovedByUser = true;
          }
          this.syncMarkerFromForm();
        }
        if (this.mapLoaded && !this.marker) {
          this.ensureMarker();
        }
        this.onChange();
        this.queuePickerForSelection();
      });
    if (this.writtenBeforeInit !== undefined) {
      this.applyWrittenCoordinates(this.writtenBeforeInit);
      this.writtenBeforeInit = undefined;
    }
    this.queuePickerForSelection();
    this.destroyRef.onDestroy(() => {
      this.geoRequest += 1;
      this.destroyPickerMap();
    });
  }

  ngAfterViewInit() {
    this.formControl.control.setValidators([this.validate.bind(this)]);
    this.formControl.control.updateValueAndValidity();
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
   * @param coordinates Coordinates value to write.
   */
  writeValue(coordinates: Coordinates): void {
    this.coordinates = coordinates;
    if (!this.coordinatesForm) {
      this.writtenBeforeInit = coordinates;
      return;
    }
    this.applyWrittenCoordinates(coordinates);
  }

  private applyWrittenCoordinates(coordinates: Coordinates) {
    this.coordinatesForm.patchValue(
      {
        lat: coordinates?.lat ?? null,
        lng: coordinates?.lng ?? null,
      },
      { emitEvent: false },
    );
    if (this.coordinatesForm.invalid) {
      this.formDirective.markAsTouched();
    }
    this.syncMarkerFromForm();
    const lngLat = this.selectedLngLat();
    if (this.mapLoaded && !this.marker && lngLat) {
      this.ensureMarker();
      if (!this.gpsFix) {
        this.map?.jumpTo({ center: lngLat, zoom: 15 });
      }
    }
    this.queuePickerForSelection();
  }

  /**
   * Not implemented but needed for the interface.
   */
  registerOnTouched(_fn: any): void {}

  /**
   * Function is replaced in registerOnChange.
   */
  propagateChange = (_: any) => {};

  validate() {
    return this.coordinatesForm.invalid
      ? {
          invalid: true,
        }
      : null;
  }

  /**
   * Emits internal value when it changes.
   */
  onChange() {
    if (
      this.coordinatesForm.valid &&
      this.coordinatesForm.get('lat').value &&
      this.coordinatesForm.get('lng').value
    ) {
      this.coordinates = {
        lat: Number(this.coordinatesForm.get('lat').value),
        lng: Number(this.coordinatesForm.get('lng').value),
      };
    } else {
      this.coordinates = null;
    }
    this.propagateChange(this.coordinates);
  }

  /**
   * Sets the disabled state of the component.
   *
   * @param isDisabled Disabled state.
   */
  setDisabledState(isDisabled: boolean): void {
    this.isDisabled = isDisabled;
    this.applyDisabledState();
    this.marker?.setDraggable(this.markerCanMove());
    this.syncMapCursor();
  }

  private applyDisabledState(): void {
    if (!this.coordinatesForm || this.positionLoading()) {
      return;
    }
    if (this.isDisabled) {
      this.coordinatesForm.disable({ emitEvent: false });
    } else {
      this.coordinatesForm.enable({ emitEvent: false });
    }
  }

  /**
   * Pans to a typed coordinate only when it is outside the current view.
   * Zoom is left unchanged.
   */
  framePicker() {
    const lngLat = this.selectedLngLat();
    if (!this.map || !this.mapLoaded || !lngLat) {
      return;
    }
    if (this.map.getBounds().contains(lngLat)) {
      return;
    }
    this.map.panTo(lngLat, { duration: 0 });
  }

  getGeoLocation() {
    const request = (this.geoRequest += 1);
    this.markerAdjusted = false;
    this.pickerRequested = false;
    this.gpsFix = null;
    this.destroyPickerMap();
    this.showPickerMap.set(false);
    this.coordinatesLoadingSuccess.set(false);
    this.coordinatesLoadingError.set(false);
    this.accuracy.set(null);
    this.runWithoutEditTracking(() => {
      this.coordinatesForm.get('lat').setValue(null);
      this.coordinatesForm.get('lng').setValue(null);
    });
    if (navigator.geolocation) {
      this.positionLoading.set(true);
      this.runWithoutEditTracking(() => {
        this.coordinatesForm.disable();
      });
      this.fetchFinishTime = Date.now() + 30000;
      this.fetchGeoLocationLoop(request);
    } else {
      this.coordinatesLoadingError.set(true);
    }
  }

  private fetchGeoLocationLoop(request: number) {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (request !== this.geoRequest) {
          return;
        }
        const accuracy = Math.round(position.coords.accuracy);
        const previous = this.accuracy();
        if (!previous || accuracy < previous) {
          this.gpsFix = {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
            accuracy,
          };
          this.accuracy.set(accuracy);
          if (!this.isDisabled && this.coordinatesForm.disabled) {
            this.runWithoutEditTracking(() => {
              this.coordinatesForm.enable();
            });
          }
          if (!this.markerAdjusted) {
            this.runWithoutEditTracking(() => {
              this.coordinatesForm.patchValue({
                lat: position.coords.latitude,
                lng: position.coords.longitude,
              });
            });
          }
        }
        this.coordinatesLoadingSuccess.set(true);
        this.revealPicker(request);
        const currentAccuracy = this.accuracy();
        if (
          Date.now() < this.fetchFinishTime &&
          currentAccuracy != null &&
          currentAccuracy > 5
        ) {
          this.fetchGeoLocationLoop(request);
        } else {
          this.finishFetchingGeoLocation();
        }
      },
      () => {
        if (request !== this.geoRequest) {
          return;
        }
        if (this.coordinatesLoadingSuccess()) {
          this.finishFetchingGeoLocation();
        } else {
          this.coordinatesLoadingError.set(true);
          this.positionLoading.set(false);
          this.applyDisabledState();
          this.marker?.setDraggable(this.markerCanMove());
          this.syncMapCursor();
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 5000,
      },
    );
  }

  private finishFetchingGeoLocation() {
    this.positionLoading.set(false);
    this.applyDisabledState();
    this.marker?.setDraggable(this.markerCanMove());
    this.syncMapCursor();
    if (!this.isDisabled) {
      this.onChange();
    }
  }

  /** Map clicks and drags wait until GPS has finished and the control is enabled. */
  private markerCanMove(): boolean {
    return !this.isDisabled && !this.positionLoading();
  }

  private syncMapCursor() {
    if (!this.map) {
      return;
    }
    this.map.getCanvas().style.cursor = this.markerCanMove() ? 'crosshair' : '';
  }

  /**
   * Opens the map for a stored coordinate pair, before any GPS request.
   * A fresh fix still owns the map while positioning is running.
   */
  private queuePickerForSelection() {
    if (!this.coordinatesForm || this.gpsFix || this.positionLoading()) {
      return;
    }
    const hasSelection = !!this.selectedLngLat();
    const hasReferences = this.referenceMarkers.length > 0;
    if (!hasSelection) {
      if (this.bothCoordinateFieldsEmpty() && !hasReferences) {
        this.pickerRequested = false;
        this.destroyPickerMap();
        this.showPickerMap.set(false);
        return;
      }
      if (!this.bothCoordinateFieldsEmpty()) {
        return;
      }
    }
    if (this.map || this.pickerRequested || this.pickerOpenScheduled) {
      return;
    }
    this.pickerOpenScheduled = true;
    queueMicrotask(() => {
      this.pickerOpenScheduled = false;
      if (this.gpsFix || this.positionLoading() || this.map) {
        return;
      }
      if (!this.selectedLngLat() && this.referenceMarkers.length === 0) {
        return;
      }
      this.openPickerMap(
        () =>
          !this.gpsFix &&
          (!!this.selectedLngLat() || this.referenceMarkers.length > 0),
      );
    });
  }

  /**
   * Shows the topo base map once a fix exists.
   * No style, a failed style request, or tiles that never arrive fall back to the accuracy text.
   */
  private revealPicker(request: number) {
    if (request !== this.geoRequest) {
      return;
    }
    if (this.map) {
      this.syncPickerOverlay(!this.markerAdjusted);
      return;
    }
    if (this.pickerRequested || !this.gpsFix) {
      return;
    }
    this.openPickerMap(() => request === this.geoRequest && !!this.gpsFix);
  }

  private openPickerMap(stillRelevant: () => boolean) {
    this.pickerRequested = true;
    this.store
      .select(selectInstanceSettingsState)
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe((settings) => {
        if (!stillRelevant()) {
          return;
        }
        const center = this.pickerCenter();
        const styleUrl = styleUrlForTopoBaseLayer(
          resolveMapBaseLayers(settings?.mapBaseLayers),
        );
        if (!styleUrl || !center) {
          return;
        }
        this.mapStyleUrl = styleUrl;
        this.showPickerMap.set(true);
        this.cdr.detectChanges();
        this.mountPickerMap();
      });
  }

  private mountPickerMap() {
    const container = this.pickerMap?.nativeElement;
    const center = this.pickerCenter();
    if (!container || !this.mapStyleUrl || !center) {
      this.fallbackToAccuracy();
      return;
    }
    this.mapLoaded = false;
    this.receivedMapData = false;
    this.mapTilesFailed = false;
    try {
      this.map = new MaplibreMap({
        container,
        style: this.mapStyleUrl,
        center,
        zoom: 15,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        fadeDuration: 0,
      });
      this.map.on('load', () => {
        this.onPickerLoad();
      });
      this.map.on('click', (event) => {
        const lngLat = (event as { lngLat?: { lng: number; lat: number } })
          .lngLat;
        if (!lngLat || !this.markerCanMove()) {
          return;
        }
        this.moveMarkerTo(lngLat.lng, lngLat.lat);
      });
      this.map.on('error', (event) => {
        this.onPickerError(event as MapPickerErrorEvent);
      });
      this.map.on('data', (event) => {
        if (this.receivedMapData || !this.isRenderedTile(event)) {
          return;
        }
        this.receivedMapData = true;
        this.clearMapLoadTimer();
      });
    } catch {
      this.fallbackToAccuracy();
      return;
    }
    this.armMapLoadTimer();
  }

  private onPickerLoad() {
    if (!this.map) {
      return;
    }
    this.mapLoaded = true;
    this.map.resize();
    this.syncMapCursor();
    this.syncReferenceMarkers();
    if (this.gpsFix) {
      this.syncPickerOverlay(true);
      return;
    }
    this.ensureMarker();
    if (this.referenceMarkers.length > 0) {
      return;
    }
    const lngLat = this.selectedLngLat();
    if (lngLat) {
      this.map.jumpTo({ center: lngLat, zoom: 15 });
    }
  }

  private bothCoordinateFieldsEmpty(): boolean {
    const lat = this.coordinatesForm?.get('lat')?.value;
    const lng = this.coordinatesForm?.get('lng')?.value;
    return (lat == null || lat === '') && (lng == null || lng === '');
  }

  private onPickerError(event: MapPickerErrorEvent) {
    if (!this.map || this.receivedMapData) {
      return;
    }
    if (event.sourceId) {
      this.mapTilesFailed = true;
      this.armMapLoadTimer();
      return;
    }
    if (!this.mapLoaded && isUnreachableMapStyle(event.error)) {
      this.fallbackToAccuracy();
    }
  }

  private isRenderedTile(event: unknown): boolean {
    return (
      typeof event === 'object' &&
      event != null &&
      'tile' in event &&
      (event as { tile?: unknown }).tile != null
    );
  }

  private armMapLoadTimer() {
    if (this.mapLoadTimer != null) {
      return;
    }
    this.mapLoadTimer = setTimeout(() => {
      this.mapLoadTimer = undefined;
      if (!this.map || this.receivedMapData) {
        return;
      }
      if (!this.mapLoaded || this.mapTilesFailed) {
        this.fallbackToAccuracy();
      }
    }, GPS_PICKER_MAP_LOAD_TIMEOUT_MS);
  }

  private clearMapLoadTimer() {
    if (this.mapLoadTimer != null) {
      clearTimeout(this.mapLoadTimer);
      this.mapLoadTimer = undefined;
    }
  }

  private fallbackToAccuracy() {
    this.destroyPickerMap();
    this.showPickerMap.set(false);
  }

  private syncPickerOverlay(fit: boolean) {
    if (!this.mapLoaded) {
      return;
    }
    this.ensureMarker();
    this.updateAccuracyCircle(fit);
  }

  private ensureMarker() {
    const lngLat = this.selectedLngLat() ?? this.fixLngLat();
    if (!lngLat || !this.map) {
      return;
    }
    if (!this.marker) {
      this.marker = new Marker({
        draggable: this.markerCanMove(),
        color: '#1d4ed8',
      })
        .setLngLat(lngLat)
        .addTo(this.map);
      this.marker.on('dragend', () => this.applyDraggedMarker());
      return;
    }
    if (!this.markerAdjusted) {
      this.marker.setLngLat(lngLat);
    }
    this.marker.setDraggable(this.markerCanMove());
  }

  private applyDraggedMarker() {
    if (!this.marker) {
      return;
    }
    if (!this.markerCanMove()) {
      const lngLat = this.selectedLngLat() ?? this.fixLngLat();
      if (lngLat) {
        this.marker.setLngLat(lngLat);
      }
      return;
    }
    const { lng, lat } = this.marker.getLngLat();
    this.moveMarkerTo(lng, lat);
  }

  /**
   * Moves the chosen point without refitting the map, so the user's zoom stays put.
   */
  private moveMarkerTo(lng: number, lat: number) {
    if (!this.markerCanMove() || !this.map) {
      return;
    }
    this.markerAdjusted = true;
    this.pinMovedByUser = true;
    this.runWithoutEditTracking(() => {
      this.coordinatesForm.patchValue({ lat, lng });
    });
    if (!this.marker) {
      this.ensureMarker();
      return;
    }
    this.marker.setLngLat([lng, lat]);
  }

  private updateAccuracyCircle(fit: boolean) {
    if (!this.map || !this.mapLoaded || !this.gpsFix) {
      return;
    }
    const feature = accuracyCircleFeature(
      this.gpsFix.lng,
      this.gpsFix.lat,
      this.gpsFix.accuracy,
    );
    const source = this.map.getSource('gps-accuracy') as
      GeoJSONSource | undefined;
    if (source) {
      source.setData(feature);
    } else {
      this.map.addSource('gps-accuracy', { type: 'geojson', data: feature });
      this.map.addLayer({
        id: 'gps-accuracy-fill',
        type: 'fill',
        source: 'gps-accuracy',
        paint: { 'fill-color': '#2563eb', 'fill-opacity': 0.18 },
      });
      this.map.addLayer({
        id: 'gps-accuracy-line',
        type: 'line',
        source: 'gps-accuracy',
        paint: { 'line-color': '#2563eb', 'line-width': 2 },
      });
    }
    if (!fit) {
      return;
    }
    const bounds = ringBounds(feature.geometry.coordinates[0]);
    if (!bounds) {
      return;
    }
    const selected = this.markerAdjusted ? this.selectedLngLat() : null;
    if (selected) {
      bounds[0][0] = Math.min(bounds[0][0], selected[0]);
      bounds[0][1] = Math.min(bounds[0][1], selected[1]);
      bounds[1][0] = Math.max(bounds[1][0], selected[0]);
      bounds[1][1] = Math.max(bounds[1][1], selected[1]);
    }
    this.map.fitBounds(bounds, { padding: 32, maxZoom: 17, duration: 0 });
  }

  private syncMarkerFromForm() {
    const lngLat = this.selectedLngLat();
    if (!this.marker || !lngLat) {
      return;
    }
    this.marker.setLngLat(lngLat);
  }

  private selectedLngLat(): [number, number] | null {
    const latRaw = this.coordinatesForm?.get('lat')?.value;
    const lngRaw = this.coordinatesForm?.get('lng')?.value;
    if (latRaw == null || latRaw === '' || lngRaw == null || lngRaw === '') {
      return null;
    }
    const lat = Number(latRaw);
    const lng = Number(lngRaw);
    if (!isValidLatitude(lat) || !isValidLongitude(lng)) {
      return null;
    }
    return [lng, lat];
  }

  private fixLngLat(): [number, number] | null {
    if (!this.gpsFix) {
      return null;
    }
    return [this.gpsFix.lng, this.gpsFix.lat];
  }

  private runWithoutEditTracking(fn: () => void) {
    this.editSuppression += 1;
    try {
      fn();
    } finally {
      this.editSuppression -= 1;
    }
  }

  private pickerCenter(): [number, number] | null {
    return (
      this.fixLngLat() ?? this.selectedLngLat() ?? this.firstReferenceLngLat()
    );
  }

  private firstReferenceLngLat(): [number, number] | null {
    const point = this.referenceMarkers.find(
      (marker) => isValidLatitude(marker.lat) && isValidLongitude(marker.lng),
    );
    return point ? [point.lng, point.lat] : null;
  }

  /**
   * Fits the chosen point and the other markers into view.
   * Skipped after the user has moved the pin, and while a GPS fix owns the frame.
   */
  private frameReferenceContext() {
    if (this.pinMovedByUser || this.gpsFix || !this.map) {
      return;
    }
    const points: [number, number][] = [];
    for (const marker of this.referenceMarkers) {
      if (isValidLatitude(marker.lat) && isValidLongitude(marker.lng)) {
        points.push([marker.lng, marker.lat]);
      }
    }
    const selected = this.selectedLngLat();
    if (selected) {
      points.push(selected);
    }
    if (points.length === 0) {
      return;
    }
    if (points.length === 1) {
      this.map.jumpTo({ center: points[0], zoom: 15 });
      return;
    }
    let west = Infinity;
    let south = Infinity;
    let east = -Infinity;
    let north = -Infinity;
    for (const point of points) {
      west = Math.min(west, point[0]);
      south = Math.min(south, point[1]);
      east = Math.max(east, point[0]);
      north = Math.max(north, point[1]);
    }
    this.map.fitBounds(
      [
        [west, south],
        [east, north],
      ],
      { padding: 40, maxZoom: 16, duration: 0 },
    );
  }

  private syncReferenceMarkers() {
    if (!this.map || !this.mapLoaded) {
      return;
    }
    const points = this.referenceMarkers ?? [];
    const key = points
      .map(
        (point) =>
          `${point.id}:${point.lng}:${point.lat}:${point.imageUrl ?? ''}:${point.title}`,
      )
      .join('|');
    if (key === this.referenceMarkerKey) {
      return;
    }
    this.clearReferenceMarkers();
    this.referenceMarkerKey = key;
    const label = this.translocoService.translate('coordinatesReferenceImage');
    for (const point of points) {
      if (
        !isValidLatitude(point.lat) ||
        !isValidLongitude(point.lng) ||
        (!point.imageUrl && !point.title)
      ) {
        continue;
      }
      const marker = new Marker({
        color: REFERENCE_MARKER_COLOR,
        draggable: false,
        opacity: REFERENCE_MARKER_OPACITY,
      })
        .setLngLat([point.lng, point.lat])
        .addTo(this.map);
      const element = marker.getElement();
      element.classList.add('coordinates-reference-marker');
      element.setAttribute('aria-label', point.title || label);
      element.addEventListener('mouseenter', () => {
        if (!this.map) {
          return;
        }
        this.referencePreview.show(this.map, point, label);
      });
      element.addEventListener('mouseleave', () =>
        this.referencePreview.scheduleHide(),
      );
      element.addEventListener('click', (event) => event.stopPropagation());
      element.addEventListener('mousedown', (event) => event.stopPropagation());
      this.referenceMarkersOnMap.push(marker);
    }
    this.marker?.addTo(this.map);
    this.frameReferenceContext();
  }

  private clearReferenceMarkers() {
    this.referencePreview.destroy();
    for (const marker of this.referenceMarkersOnMap) {
      marker.remove();
    }
    this.referenceMarkersOnMap = [];
    this.referenceMarkerKey = '';
  }

  private destroyPickerMap() {
    this.clearMapLoadTimer();
    this.clearReferenceMarkers();
    const map = this.map;
    const marker = this.marker;
    this.map = undefined;
    this.marker = undefined;
    this.mapLoaded = false;
    this.receivedMapData = false;
    this.mapTilesFailed = false;
    marker?.remove();
    map?.remove();
  }
}
