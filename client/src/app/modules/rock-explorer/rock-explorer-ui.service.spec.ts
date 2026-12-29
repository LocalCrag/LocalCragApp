import { TestBed } from '@angular/core/testing';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { selectIsModerator } from '../../ngrx/selectors/auth.selectors';
import { RockExplorerFeature } from '../../models/rock-explorer-feature';
import { POTENTIAL_FILL_COLORS } from './map/rock-explorer-map.constants';
import {
  RockExplorerCommand,
  RockExplorerUiService,
} from './rock-explorer-ui.service';

function feature(
  id: string,
  status: RockExplorerFeature['status'],
): RockExplorerFeature {
  const f = new RockExplorerFeature();
  f.id = id;
  f.status = status;
  return f;
}

const vectorConfig = {
  id: 'ns',
  name: 'Nature',
  opacity: 0.4,
  type: 'vector',
  layers: [
    { name: 'NSG', sourceLayer: 'nsg', color: '#111111' },
    { name: 'LSG', sourceLayer: 'lsg', defaultActive: false },
    { name: 'No source', sourceLayer: '  ' },
    {
      sourceLayer: 'cat',
      paintMode: 'categorical',
      categoricalProperty: ' kind ',
      categoricalStops: [
        { value: 'a', color: '#aaaaaa' },
        { value: '  ', color: '#bbbbbb' },
        { value: 'b' },
      ],
    },
  ],
};

const rasterConfig = { id: 'ortho', name: '  ', opacity: 7 };

describe('RockExplorerUiService', () => {
  let ui: RockExplorerUiService;
  let store: MockStore;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        RockExplorerUiService,
        provideMockStore({
          selectors: [{ selector: selectIsModerator, value: false }],
        }),
      ],
    });
    ui = TestBed.inject(RockExplorerUiService);
    store = TestBed.inject(MockStore);
  });

  describe('canEditFeature', () => {
    it('allows members to edit new features and drafts but not published ones', () => {
      expect(ui.canEditFeature()).toBe(true);
      ui.editingFeature.set(feature('', 'published'));
      expect(ui.canEditFeature()).toBe(true);
      ui.editingFeature.set(feature('f1', 'draft'));
      expect(ui.canEditFeature()).toBe(true);
      ui.editingFeature.set(feature('f1', 'published'));
      expect(ui.canEditFeature()).toBe(false);
    });

    it('allows moderators to edit published features', () => {
      store.overrideSelector(selectIsModerator, true);
      store.refreshState();
      ui.editingFeature.set(feature('f1', 'published'));
      expect(ui.canEditFeature()).toBe(true);
    });
  });

  it('looks up option labels and returns an empty string for unknown values', () => {
    ui.potentialOptions.set([{ label: 'High', value: 'HIGH' }]);
    ui.rockQualityOptions.set([{ label: 'Good', value: 'GOOD' }]);
    ui.rockTypeOptions.set([{ label: 'Granite', value: 'GRANITE' }]);
    expect(ui.potentialLabel('HIGH')).toBe('High');
    expect(ui.potentialLabel('LOW')).toBe('');
    expect(ui.rockQualityLabel('GOOD')).toBe('Good');
    expect(ui.rockTypeLabel(null)).toBe('');
    expect(ui.rockTypeLabel('GRANITE')).toBe('Granite');
  });

  it('maps potentials to fill colors with a NONE fallback', () => {
    expect(ui.potentialColor('HIGH')).toBe(POTENTIAL_FILL_COLORS['HIGH']);
    expect(ui.potentialColor(null)).toBe(POTENTIAL_FILL_COLORS['NONE']);
    expect(ui.potentialColor('UNKNOWN')).toBe(POTENTIAL_FILL_COLORS['NONE']);
  });

  it('dispatches commands to subscribers', () => {
    const received: RockExplorerCommand[] = [];
    ui.commands$.subscribe((command) => received.push(command));
    ui.dispatch({ type: 'syncNow' });
    expect(received).toEqual([{ type: 'syncNow' }]);
  });

  describe('draw mode', () => {
    it('derives polygon/draw tool flags', () => {
      ui.setDrawMode('point');
      expect(ui.isDrawToolActive()).toBe(true);
      expect(ui.isPolygonToolActive()).toBe(false);
      ui.setDrawMode('editPolygon');
      expect(ui.isPolygonToolActive()).toBe(true);
      ui.setDrawMode('select');
      expect(ui.isDrawToolActive()).toBe(false);
    });

    it('ignores draw mode changes while Record mode is active', () => {
      ui.recordModeActive.set(true);
      ui.setDrawMode('polygon');
      expect(ui.drawMode()).toBe('select');
      expect(ui.canUseGeometryTools()).toBe(false);
    });
  });

  it('toggles filters and tracks storage availability for Record', () => {
    ui.toggleFilters();
    expect(ui.showFilters()).toBe(true);
    ui.toggleFilters();
    expect(ui.showFilters()).toBe(false);
    ui.storageOk.set(false);
    expect(ui.canStartRecord()).toBe(false);
  });

  it('initBaseLayers stores layers and the selected id', () => {
    ui.initBaseLayers([{ id: 'osm', name: 'OSM' }], null);
    expect(ui.baseLayers()).toEqual([{ id: 'osm', name: 'OSM' }]);
    expect(ui.mapStyle()).toBe('');
    ui.initBaseLayers([], 'sat');
    expect(ui.mapStyle()).toBe('sat');
  });

  describe('initCustomMapLayers', () => {
    it('builds overlay infos, falling back to the id as name and clamping opacity', () => {
      ui.initCustomMapLayers([vectorConfig, rasterConfig]);
      expect(ui.hasCustomMapLayers()).toBe(true);
      const [vector, raster] = ui.customMapLayerInfos();
      expect(vector.name).toBe('Nature');
      expect(raster.name).toBe('ortho');
      expect(raster.defaultOpacity).toBe(1);
      expect(raster.subLayers).toBeUndefined();
      expect(ui.customMapLayerOpacities()).toEqual({ ns: 0.4, ortho: 1 });
    });

    it('maps vector sub-layers and drops ones without a source layer', () => {
      ui.initCustomMapLayers([vectorConfig]);
      const subLayers = ui.customMapLayerInfos()[0].subLayers!;
      expect(subLayers.map((s) => s.id)).toEqual(['ns--0', 'ns--1', 'ns--3']);
      expect(subLayers[0]).toMatchObject({
        name: 'NSG',
        color: '#111111',
        paintMode: 'solid',
        defaultActive: true,
      });
      expect(subLayers[1].defaultActive).toBe(false);
      expect(subLayers[1].color).toBe('#2d6a4f');
      expect(subLayers[2]).toMatchObject({
        name: 'cat',
        paintMode: 'categorical',
        categoricalProperty: 'kind',
        categoricalStops: [
          { value: 'a', color: '#aaaaaa' },
          { value: 'b', color: '#2d6a4f' },
        ],
      });
    });

    it('treats a non-finite opacity as 0.5', () => {
      ui.initCustomMapLayers([{ id: 'x', opacity: Number.NaN }]);
      expect(ui.customMapLayerOpacities()).toEqual({ x: 0.5 });
    });

    it('keeps session opacities for known ids and drops removed ids', () => {
      ui.initCustomMapLayers([vectorConfig, rasterConfig]);
      ui.setCustomMapLayerOpacity('ns', 0.9);
      ui.initCustomMapLayers([vectorConfig]);
      expect(ui.customMapLayerOpacities()).toEqual({ ns: 0.9 });
    });

    it('reports no overlays for an empty or invalid config', () => {
      ui.initCustomMapLayers(
        null as unknown as Parameters<typeof ui.initCustomMapLayers>[0],
      );
      expect(ui.hasCustomMapLayers()).toBe(false);
      expect(ui.customMapLayerInfos()).toEqual([]);
    });

    it('seeds visibility from the base map default overlays', () => {
      ui.initCustomMapLayers([vectorConfig, rasterConfig], ['ns']);
      expect(ui.customMapLayerVisibility()).toEqual({
        ns: true,
        'ns--0': true,
        'ns--1': false,
        'ns--3': true,
        ortho: false,
      });
      expect([...ui.activatedCustomOverlayIds()]).toEqual(['ns']);
    });
  });

  describe('overlay visibility', () => {
    beforeEach(() => {
      ui.initCustomMapLayers([vectorConfig, rasterConfig]);
    });

    it('applies sub-layer defaults only on the first activation of a parent', () => {
      ui.setCustomMapLayerVisible('ns', true);
      expect(ui.customMapLayerVisibility()['ns--1']).toBe(false);
      ui.setCustomMapLayerVisible('ns--1', true);
      ui.setCustomMapLayerVisible('ns', false);
      ui.setCustomMapLayerVisible('ns', true);
      expect(ui.customMapLayerVisibility()['ns--1']).toBe(true);
    });

    it('keeps user sub-layer choices when the base map changes', () => {
      ui.applyBaseLayerDefaultOverlays(['ns']);
      ui.setCustomMapLayerVisible('ns--0', false);
      ui.applyBaseLayerDefaultOverlays(['ortho']);
      expect(ui.customMapLayerVisibility()).toMatchObject({
        ns: false,
        'ns--0': false,
        ortho: true,
      });
      ui.applyBaseLayerDefaultOverlays(['ns']);
      expect(ui.customMapLayerVisibility()['ns--0']).toBe(false);
    });

    it('clamps opacity updates into [0, 1]', () => {
      ui.setCustomMapLayerOpacity('ns', -2);
      expect(ui.customMapLayerOpacities()['ns']).toBe(0);
      ui.setCustomMapLayerOpacity('ns', 3);
      expect(ui.customMapLayerOpacities()['ns']).toBe(1);
    });
  });

  describe('moveCustomMapLayer', () => {
    beforeEach(() => {
      ui.initCustomMapLayers([
        { id: 'a', opacity: 1 },
        { id: 'b', opacity: 1 },
        { id: 'c', opacity: 1 },
      ]);
    });

    it('moves layers up and down and returns the new order', () => {
      expect(ui.moveCustomMapLayer('b', 'up')).toEqual(['b', 'a', 'c']);
      expect(ui.moveCustomMapLayer('b', 'down')).toEqual(['a', 'b', 'c']);
      expect(ui.customMapLayerInfos().map((l) => l.id)).toEqual([
        'a',
        'b',
        'c',
      ]);
    });

    it('returns null at the edges and for unknown ids', () => {
      expect(ui.moveCustomMapLayer('a', 'up')).toBeNull();
      expect(ui.moveCustomMapLayer('c', 'down')).toBeNull();
      expect(ui.moveCustomMapLayer('zzz', 'up')).toBeNull();
    });
  });

  it('resetPanelSession clears the open feature panel', () => {
    ui.featureFormActive.set(true);
    ui.mapPickHidesPanel.set(true);
    ui.editingFeature.set(feature('f1', 'draft'));
    ui.panelOpen.set(true);
    ui.resetPanelSession();
    expect(ui.featureFormActive()).toBe(false);
    expect(ui.mapPickHidesPanel()).toBe(false);
    expect(ui.editingFeature()).toBeNull();
    expect(ui.panelOpen()).toBe(false);
  });
});
