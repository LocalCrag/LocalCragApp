import { Component, Input, OnInit, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import {
  AbstractControl,
  FormArray,
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
} from '@angular/forms';
import {
  TranslocoDirective,
  TranslocoPipe,
  TranslocoService,
} from '@jsverse/transloco';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { NgxColorsModule } from 'ngx-colors';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArrowDown,
  lucideArrowUp,
  lucideDownload,
  lucidePalette,
  lucidePlus,
  lucideSave,
  lucideTrash2,
} from '@ng-icons/lucide';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmCheckbox } from '@spartan-ng/helm/checkbox';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmSelectImports } from '@spartan-ng/helm/select';
import { HelpTipComponent } from '../../shared/components/help-tip/help-tip.component';
import { joinedSelectLabels, selectItemLabel } from '../select-item-label';
import {
  MapOverlayPaintMode,
  MapOverlaySourceKind,
  MapOverlayTileSize,
  MapOverlayType,
} from '../../../models/map-overlay';
import { FormEntryRowComponent } from '../../shared/components/form-entry-row/form-entry-row.component';
import { ControlGroupDirective } from '../../shared/forms/control-group.directive';
import { FormArrayDirective } from '../../shared/forms/form-array.directive';
import { FormControlDirective } from '../../shared/forms/form-control.directive';
import { IfErrorDirective } from '../../shared/forms/if-error.directive';
import {
  createBaseLayerGroup,
  createCategoricalStopGroup,
  createMapLayerGroup,
  createVectorLayerGroup,
  ensureBaseLayerRoleDefaults,
  overlaySelectOptions,
} from './instance-settings-maps-form';

type TileJsonAttributeInfo = {
  name: string;
  type?: string;
  values: string[];
  distinctCount?: number;
};

type TileJsonOverlayMeta = {
  loading: boolean;
  error: string | null;
  attributesBySourceLayer: Record<string, TileJsonAttributeInfo[]>;
};

@Component({
  selector: 'lc-instance-settings-maps-tab',
  imports: [
    ReactiveFormsModule,
    TranslocoDirective,
    TranslocoPipe,
    NgxColorsModule,
    NgIcon,
    HlmButton,
    HlmCheckbox,
    HlmInput,
    HlmSelectImports,
    HelpTipComponent,
    FormEntryRowComponent,
    ControlGroupDirective,
    FormArrayDirective,
    FormControlDirective,
    IfErrorDirective,
  ],
  templateUrl: './instance-settings-maps-tab.component.html',
  providers: [
    provideIcons({
      lucideArrowDown,
      lucideArrowUp,
      lucideDownload,
      lucidePalette,
      lucidePlus,
      lucideSave,
      lucideTrash2,
    }),
  ],
  styleUrl: './instance-settings-maps-tab.component.scss',
})
export class InstanceSettingsMapsTabComponent implements OnInit {
  protected readonly selectItemLabel = selectItemLabel;
  protected readonly joinedSelectLabels = joinedSelectLabels;
  @Input({ required: true }) group!: FormGroup;
  @Input() loading = false;
  @Input({ required: true }) save!: () => void;

  public sourceKindOptions: {
    label: string;
    value: MapOverlaySourceKind;
  }[] = [];
  public overlayTypeOptions: {
    label: string;
    value: MapOverlayType;
  }[] = [];
  public paintModeOptions: {
    label: string;
    value: MapOverlayPaintMode;
  }[] = [];
  public tileSizeOptions: {
    label: string;
    value: MapOverlayTileSize;
  }[] = [
    { label: '256', value: 256 },
    { label: '512', value: 512 },
  ];
  /**
   * TileJSON attribute cache keyed by the overlay's form group. An index key
   * would hand the entry to another overlay when overlays are moved or removed.
   */
  private readonly tileJsonMetaByOverlay = signal<
    ReadonlyMap<AbstractControl, TileJsonOverlayMeta>
  >(new Map());

  private fb = inject(FormBuilder);
  private http = inject(HttpClient);
  private translocoService = inject(TranslocoService);

  ngOnInit(): void {
    this.sourceKindOptions = [
      {
        label: this.translocoService.translate(
          marker(
            'instanceSettings.instanceSettingsForm.mapLayerSourceKindTilejson',
          ),
        ),
        value: 'tilejson',
      },
      {
        label: this.translocoService.translate(
          marker(
            'instanceSettings.instanceSettingsForm.mapLayerSourceKindTiles',
          ),
        ),
        value: 'tiles',
      },
    ];
    this.overlayTypeOptions = [
      {
        label: this.translocoService.translate(
          marker('instanceSettings.instanceSettingsForm.mapLayerTypeRaster'),
        ),
        value: 'raster',
      },
      {
        label: this.translocoService.translate(
          marker('instanceSettings.instanceSettingsForm.mapLayerTypeVector'),
        ),
        value: 'vector',
      },
    ];
    this.paintModeOptions = [
      {
        label: this.translocoService.translate(
          marker(
            'instanceSettings.instanceSettingsForm.mapLayerPaintModeSolid',
          ),
        ),
        value: 'solid',
      },
      {
        label: this.translocoService.translate(
          marker(
            'instanceSettings.instanceSettingsForm.mapLayerPaintModeCategorical',
          ),
        ),
        value: 'categorical',
      },
    ];
  }

  mapBaseLayersControls(): FormArray {
    return this.group.get('mapBaseLayers') as FormArray;
  }

  mapOverlaysControls(): FormArray {
    return this.group.get('mapOverlays') as FormArray;
  }

  overlaySelectOptions(): { label: string; value: string }[] {
    return overlaySelectOptions(this.mapOverlaysControls());
  }

  vectorLayersControls(overlayIndex: number): FormArray {
    return this.mapOverlaysControls()
      .at(overlayIndex)
      .get('layers') as FormArray;
  }

  categoricalStopsControls(
    overlayIndex: number,
    layerIndex: number,
  ): FormArray {
    return this.vectorLayersControls(overlayIndex)
      .at(layerIndex)
      .get('categoricalStops') as FormArray;
  }

  addBaseLayer(): void {
    const layers = this.mapBaseLayersControls();
    const isFirst = layers.length === 0;
    layers.push(
      createBaseLayerGroup(this.fb, {
        topoDefault: isFirst,
        rockExplorerDefault: isFirst,
      }),
    );
    ensureBaseLayerRoleDefaults(layers);
  }

  removeBaseLayer(index: number): void {
    this.mapBaseLayersControls().removeAt(index);
    ensureBaseLayerRoleDefaults(this.mapBaseLayersControls());
  }

  moveBaseLayer(index: number, direction: 'up' | 'down'): void {
    const layers = this.mapBaseLayersControls();
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= layers.length) {
      return;
    }
    const control = layers.at(index);
    layers.removeAt(index);
    layers.insert(target, control);
  }

  onBaseLayerRoleDefaultChange(
    index: number,
    role: 'topoDefault' | 'rockExplorerDefault',
    checked: boolean,
  ): void {
    const layers = this.mapBaseLayersControls();
    if (!checked) {
      const otherDefault = layers.controls.some(
        (group, i) => i !== index && group.get(role)?.value === true,
      );
      if (!otherDefault) {
        layers.at(index).get(role)?.setValue(true, { emitEvent: false });
        layers.updateValueAndValidity();
        return;
      }
      layers.at(index).get(role)?.setValue(false, { emitEvent: false });
      layers.updateValueAndValidity();
      return;
    }
    layers.controls.forEach((group, i) => {
      group.get(role)?.setValue(i === index, { emitEvent: false });
    });
    layers.updateValueAndValidity();
  }

  onOverlayTypeChange(overlayIndex: number): void {
    const group = this.mapOverlaysControls().at(overlayIndex);
    const layers = group.get('layers') as FormArray;
    if (group.get('type')?.value === 'vector' && layers.length === 0) {
      layers.push(createVectorLayerGroup(this.fb));
    }
    layers.updateValueAndValidity();
    group.updateValueAndValidity();
  }

  addVectorLayer(overlayIndex: number): void {
    const layers = this.vectorLayersControls(overlayIndex);
    layers.push(createVectorLayerGroup(this.fb));
    this.mapOverlaysControls().at(overlayIndex).updateValueAndValidity();
  }

  removeVectorLayer(overlayIndex: number, layerIndex: number): void {
    const layers = this.vectorLayersControls(overlayIndex);
    layers.removeAt(layerIndex);
    this.mapOverlaysControls().at(overlayIndex).updateValueAndValidity();
  }

  moveVectorLayer(
    overlayIndex: number,
    layerIndex: number,
    direction: 'up' | 'down',
  ): void {
    const layers = this.vectorLayersControls(overlayIndex);
    const target = direction === 'up' ? layerIndex - 1 : layerIndex + 1;
    if (target < 0 || target >= layers.length) {
      return;
    }
    const control = layers.at(layerIndex);
    layers.removeAt(layerIndex);
    layers.insert(target, control);
    this.mapOverlaysControls().at(overlayIndex).updateValueAndValidity();
  }

  addMapLayer(): void {
    this.mapOverlaysControls().push(createMapLayerGroup(this.fb));
  }

  removeMapLayer(index: number): void {
    const overlays = this.mapOverlaysControls();
    const removed = overlays.at(index);
    overlays.removeAt(index);
    this.tileJsonMetaByOverlay.update((current) => {
      const next = new Map(current);
      next.delete(removed);
      return next;
    });
    this.pruneBaseLayerOverlaySelections();
  }

  moveMapLayer(index: number, direction: 'up' | 'down'): void {
    const layers = this.mapOverlaysControls();
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= layers.length) {
      return;
    }
    const control = layers.at(index);
    layers.removeAt(index);
    layers.insert(target, control);
  }

  onVectorPaintModeChange(overlayIndex: number, layerIndex: number): void {
    const group = this.vectorLayersControls(overlayIndex).at(layerIndex);
    group.get('categoricalStops')?.updateValueAndValidity();
    group.updateValueAndValidity();
    this.mapOverlaysControls().at(overlayIndex).updateValueAndValidity();
  }

  addCategoricalStop(overlayIndex: number, layerIndex: number): void {
    const stops = this.categoricalStopsControls(overlayIndex, layerIndex);
    stops.push(
      createCategoricalStopGroup(this.fb, {
        color: this.paletteColor(stops.length, stops.length + 1),
      }),
    );
    this.vectorLayersControls(overlayIndex)
      .at(layerIndex)
      .updateValueAndValidity();
  }

  removeCategoricalStop(
    overlayIndex: number,
    layerIndex: number,
    stopIndex: number,
  ): void {
    const stops = this.categoricalStopsControls(overlayIndex, layerIndex);
    stops.removeAt(stopIndex);
    this.vectorLayersControls(overlayIndex)
      .at(layerIndex)
      .updateValueAndValidity();
  }

  /** TileJSON state of the overlay that is at this index right now. */
  tileJsonMeta(overlayIndex: number): TileJsonOverlayMeta | undefined {
    return this.tileJsonMetaByOverlay().get(
      this.mapOverlaysControls().at(overlayIndex),
    );
  }

  tileJsonAttributeOptions(
    overlayIndex: number,
    layerIndex: number,
  ): { label: string; value: string }[] {
    const sourceLayer = String(
      this.vectorLayersControls(overlayIndex).at(layerIndex).get('sourceLayer')
        ?.value ?? '',
    ).trim();
    const meta = this.tileJsonMeta(overlayIndex);
    const attrs = meta?.attributesBySourceLayer?.[sourceLayer] ?? [];
    return attrs.map((attr) => ({
      label:
        attr.distinctCount != null
          ? `${attr.name} (${attr.distinctCount})`
          : attr.name,
      value: attr.name,
    }));
  }

  loadTileJsonAttributes(overlayIndex: number): void {
    const group = this.mapOverlaysControls().at(overlayIndex);
    if (group.get('sourceKind')?.value !== 'tilejson') {
      this.setTileJsonMeta(group, {
        loading: false,
        error: this.translocoService.translate(
          marker(
            'instanceSettings.instanceSettingsForm.mapLayerTileJsonRequiresTilejson',
          ),
        ),
        attributesBySourceLayer: {},
      });
      return;
    }
    const url = String(group.get('url')?.value ?? '').trim();
    if (!url) {
      this.setTileJsonMeta(group, {
        loading: false,
        error: this.translocoService.translate(
          marker(
            'instanceSettings.instanceSettingsForm.mapLayerTileJsonUrlRequired',
          ),
        ),
        attributesBySourceLayer: {},
      });
      return;
    }
    this.setTileJsonMeta(group, {
      loading: true,
      error: null,
      attributesBySourceLayer: {},
    });
    this.http.get<Record<string, unknown>>(url).subscribe({
      next: (tileJson) => {
        this.setTileJsonMeta(group, {
          loading: false,
          error: null,
          attributesBySourceLayer: this.parseTileJsonAttributes(tileJson),
        });
      },
      error: () => {
        this.setTileJsonMeta(group, {
          loading: false,
          error: this.translocoService.translate(
            marker(
              'instanceSettings.instanceSettingsForm.mapLayerTileJsonLoadError',
            ),
          ),
          attributesBySourceLayer: {},
        });
      },
    });
  }

  seedCategoricalStopsFromTileJson(
    overlayIndex: number,
    layerIndex: number,
  ): void {
    const group = this.vectorLayersControls(overlayIndex).at(layerIndex);
    const sourceLayer = String(group.get('sourceLayer')?.value ?? '').trim();
    const property = String(
      group.get('categoricalProperty')?.value ?? '',
    ).trim();
    if (!sourceLayer || !property) {
      return;
    }
    const meta = this.tileJsonMeta(overlayIndex);
    const attr = (meta?.attributesBySourceLayer?.[sourceLayer] ?? []).find(
      (item) => item.name === property,
    );
    const values = attr?.values ?? [];
    if (values.length === 0) {
      return;
    }
    const stops = this.categoricalStopsControls(overlayIndex, layerIndex);
    stops.clear();
    values.forEach((value, index) => {
      stops.push(
        createCategoricalStopGroup(this.fb, {
          value,
          color: this.paletteColor(index, values.length),
        }),
      );
    });
    group.updateValueAndValidity();
  }

  private setTileJsonMeta(
    overlay: AbstractControl,
    meta: TileJsonOverlayMeta,
  ): void {
    this.tileJsonMetaByOverlay.update((current) =>
      new Map(current).set(overlay, meta),
    );
  }

  private pruneBaseLayerOverlaySelections(): void {
    const validIds = new Set(
      this.overlaySelectOptions().map((option) => option.value),
    );
    for (const group of this.mapBaseLayersControls().controls) {
      const control = group.get('defaultOverlayIds');
      const current = (control?.value ?? []) as string[];
      const next = current.filter((id) => validIds.has(id));
      if (next.length !== current.length) {
        control?.setValue(next, { emitEvent: false });
      }
    }
  }

  private parseTileJsonAttributes(
    tileJson: Record<string, unknown>,
  ): Record<string, TileJsonAttributeInfo[]> {
    const result: Record<string, TileJsonAttributeInfo[]> = {};
    const vectorLayers = Array.isArray(tileJson?.['vector_layers'])
      ? (tileJson['vector_layers'] as Record<string, unknown>[])
      : [];
    const tilestatsLayers = Array.isArray(
      (tileJson?.['tilestats'] as Record<string, unknown> | undefined)?.[
        'layers'
      ],
    )
      ? ((tileJson['tilestats'] as Record<string, unknown>)['layers'] as Record<
          string,
          unknown
        >[])
      : [];
    const statsByLayer = new Map<string, Record<string, unknown>[]>();
    for (const layer of tilestatsLayers) {
      const id = String(layer?.['layer'] ?? '').trim();
      if (!id) {
        continue;
      }
      const attrs = Array.isArray(layer?.['attributes'])
        ? (layer['attributes'] as Record<string, unknown>[])
        : [];
      statsByLayer.set(id, attrs);
    }
    for (const layer of vectorLayers) {
      const id = String(layer?.['id'] ?? '').trim();
      if (!id) {
        continue;
      }
      const fields =
        layer?.['fields'] && typeof layer['fields'] === 'object'
          ? (layer['fields'] as Record<string, unknown>)
          : {};
      const stats = statsByLayer.get(id) ?? [];
      const attrs: TileJsonAttributeInfo[] = Object.keys(fields).map((name) => {
        const stat = stats.find(
          (item) => String(item?.['attribute'] ?? '') === name,
        );
        const rawValues = Array.isArray(stat?.['values'])
          ? (stat['values'] as unknown[])
          : [];
        const values = rawValues
          .map((value) => String(value ?? '').trim())
          .filter((value) => value.length > 0);
        const distinctCount =
          typeof stat?.['count'] === 'number'
            ? (stat['count'] as number)
            : values.length || undefined;
        return {
          name,
          type: String(fields[name] ?? stat?.['type'] ?? ''),
          values,
          distinctCount,
        };
      });
      attrs.sort(
        (a, b) => (a.distinctCount ?? 9999) - (b.distinctCount ?? 9999),
      );
      result[id] = attrs;
    }
    return result;
  }

  private paletteColor(index: number, total: number): string {
    const n = Math.max(total, 1);
    const hue = Math.round((360 * index) / n);
    return this.hslToHex(hue, 62, 42);
  }

  private hslToHex(h: number, s: number, l: number): string {
    const sat = s / 100;
    const light = l / 100;
    const c = (1 - Math.abs(2 * light - 1)) * sat;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = light - c / 2;
    let r = 0;
    let g = 0;
    let b = 0;
    if (h < 60) {
      r = c;
      g = x;
    } else if (h < 120) {
      r = x;
      g = c;
    } else if (h < 180) {
      g = c;
      b = x;
    } else if (h < 240) {
      g = x;
      b = c;
    } else if (h < 300) {
      r = x;
      b = c;
    } else {
      r = c;
      b = x;
    }
    const toHex = (channel: number) =>
      Math.round((channel + m) * 255)
        .toString(16)
        .padStart(2, '0');
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  }
}
