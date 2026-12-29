import { Feature, Geometry } from 'geojson';
import { LngLatBounds, Map as MaplibreMap } from 'maplibre-gl';
import {
  extendBoundsWithGeometry,
  fitMapToFeatureCollection,
  fitMapToFeatures,
  fitMapToGeometry,
  fitMapToPositions,
} from './map-bounds';

// maplibre-gl cannot load in jsdom (Blob worker), so a minimal LngLatBounds stands in.
vi.mock('maplibre-gl', () => {
  class FakeLngLatBounds {
    private sw: [number, number] | null = null;
    private ne: [number, number] | null = null;

    extend([lng, lat]: [number, number]): this {
      this.sw = this.sw
        ? [Math.min(this.sw[0], lng), Math.min(this.sw[1], lat)]
        : [lng, lat];
      this.ne = this.ne
        ? [Math.max(this.ne[0], lng), Math.max(this.ne[1], lat)]
        : [lng, lat];
      return this;
    }

    isEmpty(): boolean {
      return !this.sw;
    }

    toArray(): [number, number][] {
      return [this.sw!, this.ne!];
    }
  }
  return { LngLatBounds: FakeLngLatBounds };
});

function fakeMap() {
  const fitBounds = vi.fn();
  return { map: { fitBounds } as unknown as MaplibreMap, fitBounds };
}

function boundsArray(call: unknown[]): number[][] {
  return (call[0] as LngLatBounds).toArray();
}

const feature = (geometry: Geometry): Feature<Geometry> => ({
  type: 'Feature',
  properties: {},
  geometry,
});

describe('map-bounds', () => {
  describe('extendBoundsWithGeometry', () => {
    it('extends with points, lines and the outer polygon ring', () => {
      const bounds = new LngLatBounds();
      expect(
        extendBoundsWithGeometry(bounds, {
          type: 'Point',
          coordinates: [1, 2],
        }),
      ).toBe(true);
      expect(
        extendBoundsWithGeometry(bounds, {
          type: 'Polygon',
          coordinates: [
            [
              [0, 0],
              [3, 4],
              [0, 0],
            ],
            [
              [-50, -50],
              [50, 50],
            ],
          ],
        }),
      ).toBe(true);
      expect(bounds.toArray()).toEqual([
        [0, 0],
        [3, 4],
      ]);
    });

    it('reports empty or unsupported geometries', () => {
      const bounds = new LngLatBounds();
      expect(
        extendBoundsWithGeometry(bounds, {
          type: 'LineString',
          coordinates: [],
        }),
      ).toBe(false);
      expect(
        extendBoundsWithGeometry(bounds, { type: 'Polygon', coordinates: [] }),
      ).toBe(false);
      expect(
        extendBoundsWithGeometry(bounds, {
          type: 'MultiPoint',
          coordinates: [[1, 1]],
        }),
      ).toBe(false);
      expect(bounds.isEmpty()).toBe(true);
    });
  });

  describe('fitMapToGeometry', () => {
    it('zooms closer for points by default', () => {
      const { map, fitBounds } = fakeMap();
      fitMapToGeometry(map, { type: 'Point', coordinates: [1, 2] });
      expect(fitBounds.mock.calls[0][1]).toEqual({
        padding: 48,
        maxZoom: 17,
        duration: 700,
      });
    });

    it('uses max zoom 18 for lines and honours overrides', () => {
      const { map, fitBounds } = fakeMap();
      fitMapToGeometry(
        map,
        {
          type: 'LineString',
          coordinates: [
            [0, 0],
            [1, 1],
          ],
        },
        { padding: 10, duration: 0 },
      );
      expect(boundsArray(fitBounds.mock.calls[0])).toEqual([
        [0, 0],
        [1, 1],
      ]);
      expect(fitBounds.mock.calls[0][1]).toEqual({
        padding: 10,
        maxZoom: 18,
        duration: 0,
      });
    });

    it('does nothing for an empty geometry', () => {
      const { map, fitBounds } = fakeMap();
      fitMapToGeometry(map, { type: 'LineString', coordinates: [] });
      expect(fitBounds).not.toHaveBeenCalled();
    });
  });

  describe('fitMapToPositions', () => {
    it('skips an empty list', () => {
      const { map, fitBounds } = fakeMap();
      fitMapToPositions(map, []);
      expect(fitBounds).not.toHaveBeenCalled();
    });

    it('uses max zoom 17 for one position and 18 for several', () => {
      const { map, fitBounds } = fakeMap();
      fitMapToPositions(map, [[5, 5]]);
      fitMapToPositions(map, [
        [5, 5],
        [6, 7],
      ]);
      expect(fitBounds.mock.calls[0][1].maxZoom).toBe(17);
      expect(fitBounds.mock.calls[1][1].maxZoom).toBe(18);
      expect(boundsArray(fitBounds.mock.calls[1])).toEqual([
        [5, 5],
        [6, 7],
      ]);
    });
  });

  describe('fitMapToFeatureCollection / fitMapToFeatures', () => {
    it('fits all features with max zoom 16', () => {
      const { map, fitBounds } = fakeMap();
      fitMapToFeatures(map, [
        feature({ type: 'Point', coordinates: [1, 1] }),
        feature({ type: 'Point', coordinates: [-2, 3] }),
      ]);
      expect(boundsArray(fitBounds.mock.calls[0])).toEqual([
        [-2, 1],
        [1, 3],
      ]);
      expect(fitBounds.mock.calls[0][1].maxZoom).toBe(16);
    });

    it('skips collections without coordinates', () => {
      const { map, fitBounds } = fakeMap();
      fitMapToFeatureCollection(map, {
        type: 'FeatureCollection',
        features: [],
      });
      fitMapToFeatures(map, [feature({ type: 'LineString', coordinates: [] })]);
      expect(fitBounds).not.toHaveBeenCalled();
    });
  });
});
