import { FeatureCollection, Geometry, Polygon } from 'geojson';
import { Map as MaplibreMap } from 'maplibre-gl';
import { RockExplorerMapLayers } from './rock-explorer-map-layers';
import {
  ROCK_EXPLORER_LAYERS as L,
  ROCK_EXPLORER_SOURCES as S,
} from './rock-explorer-map.constants';

class FakeSource {
  constructor(public data: FeatureCollection<Geometry>) {}
  setData(data: FeatureCollection<Geometry>) {
    this.data = data;
  }
}

function createMap() {
  const sources = new Map<string, FakeSource>();
  const layers = new Map<string, { id: string; [key: string]: unknown }>();
  const order: string[] = [];
  const map = {
    sources,
    layers,
    order,
    addSource: vi.fn(
      (id: string, spec: { data: FeatureCollection<Geometry> }) => {
        sources.set(id, new FakeSource(spec.data));
      },
    ),
    getSource: vi.fn((id: string) => sources.get(id)),
    addLayer: vi.fn((layer: { id: string }) => {
      layers.set(layer.id, layer);
      order.push(layer.id);
    }),
    getLayer: vi.fn((id: string) => layers.get(id)),
    moveLayer: vi.fn((id: string) => {
      order.splice(order.indexOf(id), 1);
      order.push(id);
    }),
    setFilter: vi.fn(),
    setPaintProperty: vi.fn(),
    setLayoutProperty: vi.fn(),
    hasImage: vi.fn().mockReturnValue(true),
    addImage: vi.fn(),
  };
  return map;
}

const square: Polygon = {
  type: 'Polygon',
  coordinates: [
    [
      [8, 50],
      [8.001, 50],
      [8.001, 50.001],
      [8, 50.001],
      [8, 50],
    ],
  ],
};

describe('RockExplorerMapLayers', () => {
  let map: ReturnType<typeof createMap>;
  let layers: RockExplorerMapLayers;

  beforeEach(async () => {
    map = createMap();
    layers = new RockExplorerMapLayers(map as unknown as MaplibreMap);
    await layers.addAll();
  });

  function sourceData(id: string): FeatureCollection<Geometry> {
    return map.sources.get(id)!.data;
  }

  it('creates every source and layer once, even when called again after a style reload', async () => {
    for (const id of Object.values(S)) {
      if (id === S.contextMarker) {
        continue;
      }
      expect(map.sources.has(id), id).toBe(true);
    }
    for (const id of [
      L.polygonsFill,
      L.points,
      L.localDraftsFill,
      L.draftFill,
      L.selectedPolygons,
      L.labels,
      L.imageLocations,
      L.paths,
      L.parking,
    ]) {
      expect(map.layers.has(id), id).toBe(true);
    }
    const addedLayers = map.addLayer.mock.calls.length;
    const addedSources = map.addSource.mock.calls.length;
    await layers.addAll();
    expect(map.addLayer.mock.calls.length).toBe(addedLayers);
    expect(map.addSource.mock.calls.length).toBe(addedSources);
  });

  it('keeps domain overlays above other layers', () => {
    map.addLayer({ id: 'custom-raster' });
    layers.bringOverlaysToFront();
    const overlays = [
      L.localDraftsFill,
      L.localDraftsOutline,
      L.localDraftLabels,
      L.labels,
      L.paths,
      L.pathLabels,
      L.parking,
      L.imageLocations,
      L.imageClusters,
      L.imageClusterCount,
    ];
    expect(map.order.slice(-overlays.length)).toEqual(overlays);
    expect(map.order.indexOf('custom-raster')).toBeLessThan(
      map.order.indexOf(L.localDraftsFill),
    );
  });

  it('lifts feature, draft and selection layers above a custom overlay that was moved to the top', () => {
    const before = [...map.order];
    // What RockExplorerCustomMapLayers.reorder does: moveLayer without beforeId.
    map.addLayer({ id: 'custom-raster' });

    layers.bringOverlaysToFront();

    expect(map.order[0]).toBe('custom-raster');
    for (const layerId of [
      L.polygonsFill,
      L.polygonsOutline,
      L.points,
      L.draftLine,
      L.draftFill,
      L.draftOutline,
      L.draftPoints,
      L.selectedPoints,
      L.selectedPolygons,
    ]) {
      expect(map.order.indexOf(layerId)).toBeGreaterThan(0);
    }
    // The stacking among the domain layers is the one addAll produced.
    expect(map.order.slice(1)).toEqual(before);
  });

  describe('setFeatures', () => {
    it('adds polygon area for sort keys and leaves points untouched', () => {
      layers.setFeatures({
        type: 'FeatureCollection',
        features: [
          { type: 'Feature', geometry: square, properties: { id: 'poly' } },
          {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [8, 50] },
            properties: { id: 'pt' },
          },
        ],
      });
      const [poly, point] = sourceData(S.features).features;
      expect(poly.properties?.['areaSqM']).toBeGreaterThan(7000);
      expect(point.properties).toEqual({ id: 'pt' });
    });

    it('publishes the same collection when there are no polygons', () => {
      const collection: FeatureCollection<Geometry> = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [8, 50] },
            properties: { id: 'pt' },
          },
        ],
      };
      layers.setFeatures(collection);
      expect(sourceData(S.features)).toBe(collection);
    });

    it('builds one label per feature with a localized untitled fallback', () => {
      layers.setUntitledLabels('Unbenannt', 'Entwurf');
      layers.setFeatures({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            geometry: square,
            properties: { id: 'a', title: '  Boulder  ' },
          },
          {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [8, 50] },
            properties: { id: 'b', title: '   ' },
          },
        ],
      });
      const labels = sourceData(S.labels).features;
      expect(labels.map((f) => f.properties)).toEqual([
        { id: 'a', title: 'Boulder' },
        { id: 'b', title: 'Unbenannt' },
      ]);
      expect(labels.every((f) => f.geometry.type === 'Point')).toBe(true);
    });
  });

  it('labels local draft polygons only, with the untitled draft fallback', () => {
    layers.setUntitledLabels('Unbenannt', 'Entwurf');
    layers.setLocalDrafts({
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', geometry: square, properties: { localId: 'L1' } },
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [8, 50] },
          properties: { localId: 'L2', title: 'Point draft' },
        },
      ],
    });
    expect(
      sourceData(S.localDraftLabels).features.map((f) => f.properties),
    ).toEqual([{ localId: 'L1', title: 'Entwurf' }]);
    expect(
      sourceData(S.localDrafts).features[0].properties?.['areaSqM'],
    ).toBeGreaterThan(0);

    layers.clearLocalDrafts();
    expect(sourceData(S.localDrafts).features).toEqual([]);
    expect(sourceData(S.localDraftLabels).features).toEqual([]);
  });

  it('filters both selection layers to the selected ids', () => {
    layers.applySelectionFilters(['a', 'b']);
    expect(map.setFilter).toHaveBeenCalledWith(L.selectedPoints, [
      'all',
      ['==', ['geometry-type'], 'Point'],
      ['in', ['get', 'id'], ['literal', ['a', 'b']]],
    ]);
    expect(map.setFilter).toHaveBeenCalledWith(L.selectedPolygons, [
      'all',
      ['==', ['geometry-type'], 'Polygon'],
      ['in', ['get', 'id'], ['literal', ['a', 'b']]],
    ]);
  });

  it('sets and clears the context marker', () => {
    layers.setContextMarker({ lat: 50, lng: 8 });
    expect(map.layers.has(L.contextMarker)).toBe(true);
    expect(sourceData(S.contextMarker).features[0].geometry).toEqual({
      type: 'Point',
      coordinates: [8, 50],
    });
    layers.clearContextMarker();
    expect(sourceData(S.contextMarker).features).toEqual([]);
  });

  it('clears misc overlays and optionally keeps the draft', () => {
    const point: FeatureCollection<Geometry> = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [8, 50] },
          properties: {},
        },
      ],
    };
    layers.setParking(point);
    layers.setPaths(point);
    layers.setDraft(point);
    layers.clearMiscOverlays(true);
    expect(sourceData(S.parking).features).toEqual([]);
    expect(sourceData(S.paths).features).toEqual([]);
    expect(sourceData(S.draft)).toBe(point);
    layers.clearMiscOverlays(false);
    expect(sourceData(S.draft).features).toEqual([]);
  });

  it('pushes image locations to the clustered source', () => {
    const collection: FeatureCollection<Geometry> = {
      type: 'FeatureCollection',
      features: [],
    };
    layers.setImageLocations(collection);
    expect(sourceData(S.imageLocations)).toBe(collection);
  });

  it('keeps the misc overlays when the parking icon fails to load', async () => {
    class FailingImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => this.onerror?.());
      }
    }
    vi.stubGlobal('Image', FailingImage);
    map.hasImage.mockReturnValue(false);
    map.layers.delete(L.parking);

    try {
      layers.ensureMiscOverlayLayers();
      await new Promise((resolve) => setTimeout(resolve));

      expect(map.layers.has(L.parking)).toBe(true);
      expect(map.addImage).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
