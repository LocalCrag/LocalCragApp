import { FormArray, FormBuilder } from '@angular/forms';
import { MapOverlayVectorLayer } from '../../../models/map-overlay';
import {
  applyOverlayType,
  createBaseLayerGroup,
  createMapLayerGroup,
  createMapsFormGroup,
  createVectorLayerGroup,
} from './instance-settings-maps-form';

describe('maps form arrays', () => {
  const fb = new FormBuilder();

  it('requires a topo and a Rock Explorer default on the base-layer array', () => {
    const baseLayers = createMapsFormGroup(fb).get(
      'mapBaseLayers',
    ) as FormArray;
    baseLayers.push(
      createBaseLayerGroup(fb, {
        name: 'A',
        styleUrl: 'https://example.com/a.json',
      }),
    );
    baseLayers.push(
      createBaseLayerGroup(fb, {
        name: 'B',
        styleUrl: 'https://example.com/b.json',
        topoDefault: true,
      }),
    );

    expect(baseLayers.hasError('baseLayerDefaultsRequired')).toBe(false);
    expect(baseLayers.hasError('baseLayerRockExplorerDefaultRequired')).toBe(
      true,
    );
  });

  it('puts vector source-layer rules on the layers array', () => {
    const missingName = createMapLayerGroup(fb, {
      type: 'vector',
      layers: [{ sourceLayer: '' } as MapOverlayVectorLayer],
    });
    expect(missingName.get('layers')?.hasError('vectorLayersRequired')).toBe(
      true,
    );

    const duplicate = createMapLayerGroup(fb, {
      type: 'vector',
      layers: [
        { sourceLayer: 'areas' } as MapOverlayVectorLayer,
        { sourceLayer: 'areas' } as MapOverlayVectorLayer,
      ],
    });
    expect(duplicate.get('layers')?.hasError('vectorLayersDuplicate')).toBe(
      true,
    );

    const raster = createMapLayerGroup(fb, {
      type: 'vector',
      layers: [{ sourceLayer: '' } as MapOverlayVectorLayer],
    });
    raster.get('type')?.setValue('raster');
    raster.get('layers')?.updateValueAndValidity();
    expect(raster.get('layers')?.errors).toBeNull();
  });

  it('puts categorical stop rules on the stops array', () => {
    const missing = createVectorLayerGroup(fb, {
      paintMode: 'categorical',
      categoricalProperty: 'AERA',
    });
    expect(
      missing.get('categoricalStops')?.hasError('categoricalStopsRequired'),
    ).toBe(true);

    const duplicate = createVectorLayerGroup(fb, {
      paintMode: 'categorical',
      categoricalProperty: 'AERA',
      categoricalStops: [
        { value: 'forest', color: '#111111' },
        { value: 'forest', color: '#222222' },
      ],
    });
    expect(
      duplicate.get('categoricalStops')?.hasError('categoricalStopsDuplicate'),
    ).toBe(true);

    const solid = createVectorLayerGroup(fb, { paintMode: 'solid' });
    expect(solid.get('categoricalStops')?.errors).toBeNull();
    solid.get('paintMode')?.setValue('categorical');
    solid.get('categoricalStops')?.updateValueAndValidity();
    expect(
      solid.get('categoricalStops')?.hasError('categoricalStopsRequired'),
    ).toBe(true);
  });

  it('keeps an overlay saveable after switching from vector back to raster', () => {
    const overlay = createMapLayerGroup(fb, {
      name: 'Overlay',
      url: 'https://example.com/tiles.json',
      type: 'raster',
    });
    expect(overlay.valid).toBe(true);

    // The select emits before the form control holds the new type.
    applyOverlayType(fb, overlay, 'vector');
    const layers = overlay.get('layers') as FormArray;
    expect(overlay.get('type')?.value).toBe('vector');
    expect(layers.length).toBe(1);
    expect(overlay.valid).toBe(false);

    applyOverlayType(fb, overlay, 'raster');
    expect(overlay.get('type')?.value).toBe('raster');
    expect(overlay.valid).toBe(true);

    applyOverlayType(fb, overlay, 'vector');
    expect(layers.length).toBe(1);
    expect(overlay.valid).toBe(false);
    layers.at(0).patchValue({ name: 'Areas', sourceLayer: 'areas' });
    expect(overlay.valid).toBe(true);
  });
});
