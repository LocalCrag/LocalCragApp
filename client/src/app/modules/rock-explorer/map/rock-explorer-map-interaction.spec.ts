import { DestroyRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideMockStore } from '@ngrx/store/testing';
import { FeatureCollection, Geometry, Polygon, Position } from 'geojson';
import { MapLayerMouseEvent, MapMouseEvent } from 'maplibre-gl';
import { RockExplorerFeature } from '../../../models/rock-explorer-feature';
import { RockExplorerUiService } from '../rock-explorer-ui.service';
import { RockExplorerImageLocations } from './rock-explorer-image-locations';
import {
  RockExplorerMapInteraction,
  RockExplorerMapInteractionHost,
} from './rock-explorer-map-interaction';
import { RockExplorerMapLayers } from './rock-explorer-map-layers';
import { ROCK_EXPLORER_LAYERS } from './rock-explorer-map.constants';

// The real bundle cannot load in jsdom; the interaction only needs types here.
vi.mock('maplibre-gl', () => ({ LngLatBounds: class {} }));

const square: Position[] = [
  [8, 50],
  [8.001, 50],
  [8.001, 50.001],
  [8, 50.001],
];

function polygonFeature(id: string, ring: Position[]): RockExplorerFeature {
  const feature = new RockExplorerFeature();
  feature.id = id;
  feature.status = 'published';
  feature.geometry = { type: 'Polygon', coordinates: [[...ring, ring[0]]] };
  feature.parkingSites = [];
  feature.paths = [];
  return feature;
}

function click(lng: number, lat: number): MapMouseEvent {
  return { lngLat: { lng, lat } } as unknown as MapMouseEvent;
}

function layerClick(
  features: {
    layer: string;
    properties: Record<string, unknown>;
  }[],
): MapLayerMouseEvent {
  return {
    lngLat: { lng: 8, lat: 50 },
    point: { x: 10, y: 20 },
    originalEvent: { stopPropagation: vi.fn(), clientX: 100, clientY: 200 },
    features: features.map((f) => ({
      type: 'Feature',
      layer: { id: f.layer },
      properties: f.properties,
      geometry: { type: 'Point', coordinates: [8, 50] },
    })),
  } as unknown as MapLayerMouseEvent;
}

describe('RockExplorerMapInteraction', () => {
  let ui: RockExplorerUiService;
  let layers: {
    setDraft: ReturnType<typeof vi.fn>;
    clearDraft: ReturnType<typeof vi.fn>;
    clearMiscOverlays: ReturnType<typeof vi.fn>;
    applySelectionFilters: ReturnType<typeof vi.fn>;
    ensureMiscOverlayLayers: ReturnType<typeof vi.fn>;
    setParking: ReturnType<typeof vi.fn>;
    setPaths: ReturnType<typeof vi.fn>;
  };
  let images: {
    consumingClick: boolean;
    data: FeatureCollection<Geometry>;
    hideHover: ReturnType<typeof vi.fn>;
    clearFeature: ReturnType<typeof vi.fn>;
  };
  let gallery: {
    cancelMapPick: ReturnType<typeof vi.fn>;
    applyMapPick: ReturnType<typeof vi.fn>;
  };
  let misc: {
    parkingSites: ReturnType<typeof signal>;
    paths: ReturnType<typeof signal>;
    pathDraftVertices: ReturnType<typeof signal<Position[]>>;
    selectedPathVertexIndex: ReturnType<typeof signal<number | null>>;
    cancelMapPick: ReturnType<typeof vi.fn>;
    cancelPathDraw: ReturnType<typeof vi.fn>;
    applyMapPick: ReturnType<typeof vi.fn>;
    applyPathVertex: ReturnType<typeof vi.fn>;
    getParkingMapFeatures: ReturnType<typeof vi.fn>;
    getPathMapFeatures: ReturnType<typeof vi.fn>;
    getPathDraftCollection: ReturnType<typeof vi.fn>;
    moveParkingSite: ReturnType<typeof vi.fn>;
    onParkingFieldChange: ReturnType<typeof vi.fn>;
  };
  let host: {
    [
      K in keyof RockExplorerMapInteractionHost
    ]: RockExplorerMapInteractionHost[K];
  };
  let draftGeometry: Geometry | null;
  let persistResult: boolean;
  let interaction: RockExplorerMapInteraction;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [RockExplorerUiService, provideMockStore()],
    });
    ui = TestBed.inject(RockExplorerUiService);
    layers = {
      setDraft: vi.fn(),
      clearDraft: vi.fn(),
      clearMiscOverlays: vi.fn(),
      applySelectionFilters: vi.fn(),
      ensureMiscOverlayLayers: vi.fn(),
      setParking: vi.fn(),
      setPaths: vi.fn(),
    };
    images = {
      consumingClick: false,
      data: { type: 'FeatureCollection', features: [] },
      hideHover: vi.fn(),
      clearFeature: vi.fn(),
    };
    gallery = { cancelMapPick: vi.fn(), applyMapPick: vi.fn() };
    misc = {
      parkingSites: signal([]),
      paths: signal([]),
      pathDraftVertices: signal<Position[]>([]),
      selectedPathVertexIndex: signal<number | null>(null),
      cancelMapPick: vi.fn(),
      cancelPathDraw: vi.fn(),
      applyMapPick: vi.fn(),
      applyPathVertex: vi.fn(),
      getParkingMapFeatures: vi.fn().mockReturnValue([]),
      getPathMapFeatures: vi.fn().mockReturnValue([]),
      getPathDraftCollection: vi
        .fn()
        .mockReturnValue({ type: 'FeatureCollection', features: [] }),
      moveParkingSite: vi.fn(),
      onParkingFieldChange: vi.fn(),
    };
    draftGeometry = null;
    persistResult = true;
    host = {
      map: undefined,
      layers: layers as unknown as RockExplorerMapLayers,
      ui,
      cdr: { markForCheck: vi.fn() } as never,
      destroyRef: {} as DestroyRef,
      images: images as unknown as RockExplorerImageLocations,
      getMiscEditMode: () => false,
      setMiscEditMode: vi.fn(),
      getDraftGeometry: () => draftGeometry,
      setDraftGeometry: vi.fn((geometry: Geometry | null) => {
        draftGeometry = geometry;
      }),
      getPanelMisc: () => misc as never,
      getPanelGallery: () => gallery as never,
      showCreateForm: vi.fn(),
      openEditPanel: vi.fn(),
      continueDraft: vi.fn(),
      closePanel: vi.fn(),
      syncFeatureUrl: vi.fn(),
      featureOverlapMeta: vi.fn((id: string) => ({
        title: `Feature ${id}`,
        areaSqM: id === 'small' ? 10 : 1000,
      })),
      draftOverlapMeta: vi.fn(() => ({ title: null, areaSqM: 500 })),
      presentOverlapChoices: vi.fn(),
      persistFeatureGeometry: vi.fn(() => Promise.resolve(persistResult)),
    };
    interaction = new RockExplorerMapInteraction(host);
  });

  describe('polygon drawing', () => {
    beforeEach(() => {
      ui.panelOpen.set(true);
      ui.showFilters.set(true);
      interaction.setRockExplorerDrawMode('polygon');
    });

    it('closes the panel and filters when a draw tool starts', () => {
      expect(ui.drawMode()).toBe('polygon');
      expect(ui.showFilters()).toBe(false);
      expect(host.closePanel).toHaveBeenCalled();
    });

    it('adds vertices on click and undoes the last one', () => {
      interaction.onMapClick(click(8, 50));
      interaction.onMapClick(click(8.001, 50));
      expect(ui.polygonVertexCount()).toBe(2);
      interaction.undoPolygonVertex();
      expect(ui.polygonVertexCount()).toBe(1);
      expect(layers.setDraft).toHaveBeenCalled();
    });

    it('does not finish with fewer than three vertices', () => {
      interaction.onMapClick(click(8, 50));
      interaction.onMapClick(click(8.001, 50));
      interaction.finishPolygon();
      expect(host.setDraftGeometry).not.toHaveBeenCalled();
      expect(ui.drawMode()).toBe('polygon');
    });

    it('does not finish a self-intersecting ring', () => {
      for (const [lng, lat] of [square[0], square[2], square[1], square[3]]) {
        interaction.onMapClick(click(lng, lat));
      }
      expect(ui.polygonSelfIntersecting()).toBe(true);
      interaction.finishPolygon();
      expect(host.setDraftGeometry).not.toHaveBeenCalled();
    });

    it('opens the create form with a closed polygon', async () => {
      ui.sessionsPanelOpen.set(true);
      ui.listPanelOpen.set(true);
      for (const [lng, lat] of square) {
        interaction.onMapClick(click(lng, lat));
      }
      interaction.finishPolygon();
      expect(draftGeometry).toEqual({
        type: 'Polygon',
        coordinates: [[...square, square[0]]],
      });
      expect(ui.drawMode()).toBe('select');
      expect(ui.polygonVertexCount()).toBe(0);
      expect(ui.featureFormActive()).toBe(true);
      expect(ui.panelOpen()).toBe(true);
      expect(ui.sessionsPanelOpen()).toBe(false);
      expect(ui.listPanelOpen()).toBe(false);
      expect(images.clearFeature).toHaveBeenCalled();
      expect(host.syncFeatureUrl).toHaveBeenCalledWith(null);
      await Promise.resolve();
      expect(host.showCreateForm).toHaveBeenCalled();
    });

    it('cancelling resets to select mode without reopening a panel', () => {
      interaction.onMapClick(click(8, 50));
      interaction.cancelPolygonDraw();
      expect(ui.drawMode()).toBe('select');
      expect(ui.polygonVertexCount()).toBe(0);
      expect(host.openEditPanel).not.toHaveBeenCalled();
    });

    describe('dragging a vertex', () => {
      function vertexMouseDown(index: number): MapLayerMouseEvent {
        return {
          preventDefault: vi.fn(),
          features: [{ properties: { vertexIndex: index } }],
        } as unknown as MapLayerMouseEvent;
      }

      beforeEach(() => {
        host.map = {
          getCanvas: () => ({
            style: {},
            getBoundingClientRect: () => ({ left: 0, top: 0 }),
          }),
          unproject: ([x, y]: [number, number]) => ({
            lng: 8 + x / 1000,
            lat: 50 + y / 1000,
          }),
          dragPan: { enable: vi.fn(), disable: vi.fn() },
        } as never;
        interaction.onMapClick(click(8, 50));
        interaction.onMapClick(click(8.001, 50));
        interaction.onMapClick(click(8.001, 50.001));
      });

      it('does not swallow the next map click after a vertex was dragged', async () => {
        interaction.onDraftVertexMouseDown(vertexMouseDown(1));
        window.dispatchEvent(
          new MouseEvent('mousemove', { clientX: 40, clientY: 40 }),
        );
        // A real drag: the browser sends no click after this mouseup.
        window.dispatchEvent(new MouseEvent('mouseup'));
        expect(interaction.isDraggingVertex).toBe(false);
        await new Promise((resolve) => setTimeout(resolve));

        interaction.onMapClick(click(8, 50.001));

        expect(ui.polygonVertexCount()).toBe(4);
      });

      it('still swallows the click that belongs to a press on a vertex', () => {
        interaction.onDraftVertexMouseDown(vertexMouseDown(1));
        window.dispatchEvent(new MouseEvent('mouseup'));
        // Same task as the mouseup: this is the click of the press itself.
        interaction.onMapClick(click(8.001, 50));

        expect(ui.polygonVertexCount()).toBe(3);
      });
    });
  });

  it('point mode opens the create form for the clicked point', () => {
    interaction.setRockExplorerDrawMode('point');
    interaction.onMapClick(click(8.5, 50.5));
    expect(draftGeometry).toEqual({ type: 'Point', coordinates: [8.5, 50.5] });
    expect(ui.drawMode()).toBe('select');
  });

  it('ignores draw tool changes during Record mode', () => {
    ui.recordModeActive.set(true);
    interaction.setRockExplorerDrawMode('polygon');
    expect(ui.drawMode()).toBe('select');
  });

  it('ignores map clicks consumed by an image marker', () => {
    interaction.setRockExplorerDrawMode('point');
    images.consumingClick = true;
    interaction.onMapClick(click(8, 50));
    expect(host.setDraftGeometry).not.toHaveBeenCalled();
  });

  describe('editing an existing polygon', () => {
    let feature: RockExplorerFeature;

    beforeEach(() => {
      feature = polygonFeature('f1', square);
      ui.editingFeature.set(feature);
      ui.panelOpen.set(true);
      ui.featureFormActive.set(true);
      interaction.startPolygonEdit();
    });

    it('loads the ring without its closing vertex and hides the panel', () => {
      expect(ui.drawMode()).toBe('editPolygon');
      expect(ui.polygonVertexCount()).toBe(4);
      expect(ui.geometryEditActive()).toBe(true);
      expect(ui.panelOpen()).toBe(false);
      expect(ui.featureFormActive()).toBe(false);
    });

    it('saves the edited ring and resets the tool on success', async () => {
      interaction.finishPolygon();
      expect(host.persistFeatureGeometry).toHaveBeenCalledWith(feature, {
        type: 'Polygon',
        coordinates: [[...square, square[0]]],
      });
      await Promise.resolve();
      await Promise.resolve();
      expect(ui.drawMode()).toBe('select');
      expect(ui.geometryEditActive()).toBe(false);
    });

    it('keeps edit mode when saving fails', async () => {
      persistResult = false;
      interaction.finishPolygon();
      await Promise.resolve();
      await Promise.resolve();
      expect(ui.drawMode()).toBe('editPolygon');
      expect(ui.geometryEditActive()).toBe(true);
    });

    it('does not save while another save is running', () => {
      ui.saving.set(true);
      interaction.finishPolygon();
      expect(host.persistFeatureGeometry).not.toHaveBeenCalled();
    });

    it('reopens the feature panel when the edit is cancelled', () => {
      interaction.cancelPolygonDraw();
      expect(host.openEditPanel).toHaveBeenCalledWith('f1');
      expect(ui.geometryEditActive()).toBe(false);
    });
  });

  it('does not start a polygon edit for unsaved or point features', () => {
    const point = new RockExplorerFeature();
    point.id = 'p';
    point.geometry = { type: 'Point', coordinates: [8, 50] };
    ui.editingFeature.set(point);
    interaction.startPolygonEdit();
    ui.editingFeature.set(polygonFeature('', square));
    interaction.startPolygonEdit();
    expect(ui.drawMode()).toBe('select');
  });

  it('redraw as point saves the clicked location onto the feature', () => {
    const feature = polygonFeature('f1', square);
    ui.editingFeature.set(feature);
    interaction.startRedrawAsPoint();
    expect(ui.drawMode()).toBe('point');
    interaction.onMapClick(click(9, 51));
    expect(host.persistFeatureGeometry).toHaveBeenCalledWith(feature, {
      type: 'Point',
      coordinates: [9, 51],
    });
    expect(host.setDraftGeometry).not.toHaveBeenCalled();
  });

  it('redraw as polygon saves onto the feature instead of creating one', () => {
    const feature = polygonFeature('f1', square);
    ui.editingFeature.set(feature);
    interaction.startRedrawAsPolygon();
    for (const [lng, lat] of square) {
      interaction.onMapClick(click(lng, lat));
    }
    interaction.finishPolygon();
    expect(host.persistFeatureGeometry).toHaveBeenCalled();
    expect(host.setDraftGeometry).not.toHaveBeenCalled();
  });

  it('builds geometry from image, parking and path overlay points', () => {
    const feature = polygonFeature('f1', square);
    ui.editingFeature.set(feature);
    images.data = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [8, 50] },
          properties: {},
        },
      ],
    };
    misc.parkingSites.set([{ id: 'p', lat: 50, lng: 8.01 }]);
    misc.paths.set([
      {
        id: 'path',
        geometry: {
          type: 'LineString',
          coordinates: [
            [8.01, 50.01],
            [8, 50.01],
          ],
        },
      },
    ]);
    interaction.redrawGeometryFromOverlays();
    const [, geometry] = vi.mocked(host.persistFeatureGeometry).mock
      .calls[0] as [RockExplorerFeature, Polygon];
    expect(geometry.type).toBe('Polygon');
    const ring = geometry.coordinates[0];
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    expect(ring.length).toBe(5);
  });

  describe('feature select clicks', () => {
    it('opens a clicked point feature', () => {
      interaction.onFeatureSelectClick(
        layerClick([
          { layer: ROCK_EXPLORER_LAYERS.points, properties: { id: 'pt' } },
        ]),
      );
      expect(host.openEditPanel).toHaveBeenCalledWith('pt', { focus: true });
    });

    it('opens the only polygon under the cursor', () => {
      interaction.onFeatureSelectClick(
        layerClick([
          {
            layer: ROCK_EXPLORER_LAYERS.polygonsFill,
            properties: { id: 'big' },
          },
        ]),
      );
      expect(host.openEditPanel).toHaveBeenCalledWith('big', { focus: true });
    });

    it('asks which polygon was meant when several overlap, smallest first', () => {
      const event = layerClick([
        {
          layer: ROCK_EXPLORER_LAYERS.polygonsFill,
          properties: { id: 'big' },
        },
        {
          layer: ROCK_EXPLORER_LAYERS.polygonsFill,
          properties: { id: 'small' },
        },
      ]);
      interaction.onFeatureSelectClick(event);
      expect(host.presentOverlapChoices).toHaveBeenCalledWith(
        [
          { id: 'small', kind: 'feature', title: 'Feature small', areaSqM: 10 },
          { id: 'big', kind: 'feature', title: 'Feature big', areaSqM: 1000 },
        ],
        { x: 100, y: 200 },
      );
      // The local-draft layer handler fires for the same DOM click.
      interaction.onLocalDraftClick(event);
      expect(host.presentOverlapChoices).toHaveBeenCalledTimes(1);
    });

    it('continues a local draft when it is the only polygon', () => {
      interaction.onLocalDraftClick(
        layerClick([
          {
            layer: ROCK_EXPLORER_LAYERS.localDraftsFill,
            properties: { localId: 'L1' },
          },
        ]),
      );
      expect(host.continueDraft).toHaveBeenCalledWith('L1');
    });

    it('ignores local draft clicks during Record mode', () => {
      ui.recordModeActive.set(true);
      interaction.onLocalDraftClick(
        layerClick([
          {
            layer: ROCK_EXPLORER_LAYERS.localDraftsFill,
            properties: { localId: 'L1' },
          },
        ]),
      );
      expect(host.continueDraft).not.toHaveBeenCalled();
    });

    it('does not select features while a draw tool is active', () => {
      interaction.setRockExplorerDrawMode('polygon');
      interaction.onFeatureSelectClick(
        layerClick([
          { layer: ROCK_EXPLORER_LAYERS.points, properties: { id: 'pt' } },
        ]),
      );
      expect(host.openEditPanel).not.toHaveBeenCalled();
    });
  });

  describe('coordinate picks', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('routes a map click to the gallery image pick and consumes the click', () => {
      interaction.onImageMapPickChange(true);
      expect(ui.pickingImageCoordinates()).toBe(true);
      expect(images.hideHover).toHaveBeenCalledWith({ force: true });
      interaction.setRockExplorerDrawMode('point');
      ui.pickingImageCoordinates.set(true);
      interaction.onMapClick(click(8, 50));
      expect(gallery.applyMapPick).toHaveBeenCalledWith(50, 8);
      expect(host.setDraftGeometry).not.toHaveBeenCalled();
    });

    it('routes a feature click to the parking pick instead of opening the feature', () => {
      interaction.onParkingMapPickChange(true);
      interaction.onFeatureSelectClick(
        layerClick([
          { layer: ROCK_EXPLORER_LAYERS.points, properties: { id: 'pt' } },
        ]),
      );
      expect(misc.applyMapPick).toHaveBeenCalledWith(50, 8);
      expect(host.openEditPanel).not.toHaveBeenCalled();
    });

    it('starting one pick cancels the others', () => {
      interaction.onPathDrawChange(true);
      interaction.onImageMapPickChange(true);
      expect(misc.cancelPathDraw).toHaveBeenCalled();
      expect(ui.drawingPath()).toBe(false);
      interaction.onParkingMapPickChange(true);
      expect(gallery.cancelMapPick).toHaveBeenCalled();
      expect(ui.pickingImageCoordinates()).toBe(false);
      expect(ui.pickingParkingCoordinates()).toBe(true);
    });

    it('adds path vertices while drawing a path and hides the panel', () => {
      ui.editingFeature.set(polygonFeature('f1', square));
      interaction.onPathDrawChange(true);
      expect(ui.drawingPath()).toBe(true);
      expect(ui.mapPickHidesPanel()).toBe(true);
      interaction.onMapClick(click(8.2, 50.2));
      expect(misc.applyPathVertex).toHaveBeenCalledWith(8.2, 50.2);
    });

    it('does not start a path draw during Record mode', () => {
      ui.recordModeActive.set(true);
      interaction.onPathDrawChange(true);
      expect(ui.drawingPath()).toBe(false);
    });
  });

  it('copies saved parking and paths onto the open feature', () => {
    const feature = polygonFeature('f1', square);
    ui.editingFeature.set(feature);
    const saved = polygonFeature('f1', square);
    saved.parkingSites = [
      { id: 'p', lat: 1, lng: 2, title: null, description: null },
    ] as RockExplorerFeature['parkingSites'];
    interaction.onMiscSaved(saved);
    expect(feature.parkingSites).toBe(saved.parkingSites);
    expect(layers.setParking).toHaveBeenCalled();
  });
});
