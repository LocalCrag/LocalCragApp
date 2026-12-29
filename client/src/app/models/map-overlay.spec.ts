import {
  MapOverlay,
  MapOverlayCategoricalStop,
  MapOverlayVectorLayer,
  resolveVectorLayerFeatureColor,
  vectorLayerPaintColor,
} from './map-overlay';

/** `_map_overlay_item` and its vector layer items in server/src/webargs_schemas/instance_settings_args.py. */
const OVERLAY_ARGS = [
  'id',
  'layers',
  'name',
  'opacity',
  'sourceKind',
  'tileSize',
  'type',
  'url',
];
const VECTOR_LAYER_ARGS = [
  'categoricalProperty',
  'categoricalStops',
  'color',
  'defaultActive',
  'name',
  'paintMode',
  'sourceLayer',
];

const vectorPayload = {
  id: 'geo',
  name: 'Geology',
  sourceKind: 'tilejson',
  url: 'https://tiles.example/geo.json',
  type: 'vector',
  opacity: 0.4,
  layers: [
    {
      name: 'Rock',
      sourceLayer: 'rock',
      paintMode: 'categorical',
      color: '#000000',
      categoricalProperty: ' kind ',
      categoricalStops: [
        { value: 'lime', color: '#ffffff' },
        { value: '  ', color: '#ff0000' },
      ],
      defaultActive: false,
    },
    { sourceLayer: 'water', color: '#0000ff' },
    { sourceLayer: '  ' },
  ],
};

describe('MapOverlay', () => {
  it('deserializes a vector overlay and drops empty layers and stops', () => {
    const overlay = MapOverlay.deserialize(vectorPayload);
    expect(overlay.type).toBe('vector');
    expect(overlay.layers.map((l) => l.sourceLayer)).toEqual(['rock', 'water']);
    const [rock, water] = overlay.layers;
    expect(rock.categoricalProperty).toBe('kind');
    expect(rock.categoricalStops.map((s) => s.value)).toEqual(['lime']);
    expect(rock.defaultActive).toBe(false);
    expect(water.name).toBe('water');
    expect(water.paintMode).toBe('solid');
    expect(water.defaultActive).toBe(true);
  });

  it('falls back to safe defaults for junk input', () => {
    const overlay = MapOverlay.deserialize({
      type: 'hologram',
      opacity: '1',
      tileSize: 1024,
    });
    expect(overlay).toMatchObject({
      id: '',
      sourceKind: 'tilejson',
      type: 'raster',
      opacity: 0.5,
      tileSize: 256,
      layers: [],
    });
  });

  it('migrates the legacy single sourceLayer form', () => {
    const overlay = MapOverlay.deserialize({
      id: 'x',
      type: 'vector',
      name: 'Legacy',
      sourceLayer: 'paths',
      color: '#123456',
    });
    expect(overlay.layers).toHaveLength(1);
    expect(overlay.layers[0]).toMatchObject({
      name: 'Legacy',
      sourceLayer: 'paths',
      color: '#123456',
    });
  });

  it('round-trips a vector overlay without the raster tile size', () => {
    const body = MapOverlay.serialize(MapOverlay.deserialize(vectorPayload));
    expect(OVERLAY_ARGS).toEqual(expect.arrayContaining(Object.keys(body)));
    expect(body).not.toHaveProperty('tileSize');
    expect(body.layers[0]).toEqual({
      name: 'Rock',
      sourceLayer: 'rock',
      paintMode: 'categorical',
      color: '#000000',
      defaultActive: false,
      categoricalProperty: 'kind',
      categoricalStops: [{ value: 'lime', color: '#ffffff' }],
    });
    for (const layer of body.layers) {
      expect(VECTOR_LAYER_ARGS).toEqual(
        expect.arrayContaining(Object.keys(layer)),
      );
    }
    expect(body.layers[1]).not.toHaveProperty('categoricalStops');
  });

  it('serializes a raster overlay with its tile size and no layers', () => {
    const body = MapOverlay.serialize(
      MapOverlay.deserialize({ id: 'r', type: 'raster', tileSize: 512 }),
    );
    expect(body.tileSize).toBe(512);
    expect(body).not.toHaveProperty('layers');
  });

  it('defaults categorical stops to a fallback color', () => {
    expect(MapOverlayCategoricalStop.deserialize({ value: 3 })).toMatchObject({
      value: '3',
      color: '#2d6a4f',
    });
  });

  describe('paint colors', () => {
    const layer = MapOverlayVectorLayer.deserialize(vectorPayload.layers[0]);

    it('builds a match expression for categorical layers', () => {
      expect(vectorLayerPaintColor(layer)).toEqual([
        'match',
        ['to-string', ['get', 'kind']],
        'lime',
        '#ffffff',
        '#000000',
      ]);
    });

    it('uses the solid color otherwise', () => {
      const solid = MapOverlayVectorLayer.deserialize({
        sourceLayer: 'a',
        color: '#abcdef',
      });
      expect(vectorLayerPaintColor(solid)).toBe('#abcdef');
    });

    it('resolves a feature color with fallback', () => {
      expect(resolveVectorLayerFeatureColor(layer, { kind: 'lime' })).toBe(
        '#ffffff',
      );
      expect(resolveVectorLayerFeatureColor(layer, { kind: 'granite' })).toBe(
        '#000000',
      );
      expect(resolveVectorLayerFeatureColor(layer, null)).toBe('#000000');
      expect(resolveVectorLayerFeatureColor({}, { kind: 'lime' })).toBe(
        '#2d6a4f',
      );
    });
  });
});
