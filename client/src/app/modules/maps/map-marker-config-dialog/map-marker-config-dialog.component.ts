import {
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

  public types = signal<MapMarkerType[]>([]);
  public mapMarkerForm: FormGroup;
  public isOpen = signal(false);
  public marker = signal<MapMarker | undefined>(undefined);
  public nameAndDescriptionHidden = signal(false);

  private destroyRef = inject(DestroyRef);
  private fb = inject(FormBuilder);
  private transloco = inject(TranslocoService);
  private store = inject(Store);
  private gymMode = false;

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
      });
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes.existingMarkers) {
      this.setTypes();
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
    if (!marker) {
      marker = new MapMarker();
      marker.type = this.defaultMarkerType;
    }
    this.marker.set(marker);
    this.setFormValue();
    this.isOpen.set(true);
    this.setTypes();
  }

  public close() {
    this.isOpen.set(false);
    // The controlled `state` binding does not dismiss the overlay on its own.
    this.dialogHost?.close();
  }

  public save() {
    if (this.mapMarkerForm.valid) {
      const marker = this.marker();
      marker.name = this.mapMarkerForm.get('name').value || null;
      marker.description = this.mapMarkerForm.get('description').value || null;
      marker.coordinates = this.mapMarkerForm.get('coordinates').value;
      marker.type = this.mapMarkerForm.get('type').value;
      if (!marker.id) {
        this.newMarker.emit(marker);
      }
      this.close();
    } else {
      this.mapMarkerForm.markAllAsTouched();
    }
  }

  /**
   * There can only be one marker of types CRAG, SECTOR and AREA for a single parent entity.
   */
  public disabledToPreventTypeDuplicates(type: MapMarkerType): boolean {
    const restrictedTypes = [
      MapMarkerType.CRAG,
      MapMarkerType.SECTOR,
      MapMarkerType.AREA,
    ];
    if (
      !restrictedTypes.includes(type) ||
      restrictedTypes.includes(this.marker()?.type)
    ) {
      return false;
    }
    return this.existingMarkers.some((marker) => marker.type === type);
  }
}
