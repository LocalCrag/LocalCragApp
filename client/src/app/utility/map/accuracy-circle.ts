import { Feature, Polygon, Position } from 'geojson';

const EARTH_RADIUS_M = 6_378_137;
const CIRCLE_STEPS = 64;
const MIN_RADIUS_M = 1;

/**
 * Closed polygon approximating a circle of `radiusMeters` around a lng/lat.
 * Radius is clamped to at least 1 m so a perfect fix still draws a visible ring.
 */
export function accuracyCircleFeature(
  lng: number,
  lat: number,
  radiusMeters: number,
): Feature<Polygon> {
  const radius = Math.max(radiusMeters, MIN_RADIUS_M);
  const latRad = (lat * Math.PI) / 180;
  const lngRad = (lng * Math.PI) / 180;
  const angular = radius / EARTH_RADIUS_M;
  const ring: Position[] = [];

  for (let step = 0; step <= CIRCLE_STEPS; step++) {
    const bearing = (step / CIRCLE_STEPS) * 2 * Math.PI;
    const lat2 = Math.asin(
      Math.sin(latRad) * Math.cos(angular) +
        Math.cos(latRad) * Math.sin(angular) * Math.cos(bearing),
    );
    const lng2 =
      lngRad +
      Math.atan2(
        Math.sin(bearing) * Math.sin(angular) * Math.cos(latRad),
        Math.cos(angular) - Math.sin(latRad) * Math.sin(lat2),
      );
    ring.push([(lng2 * 180) / Math.PI, (lat2 * 180) / Math.PI]);
  }

  return {
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: [ring] },
  };
}

/** Southwest / northeast corners of a ring, for MapLibre `fitBounds`. */
export function ringBounds(
  ring: Position[],
): [[number, number], [number, number]] | null {
  if (ring.length === 0) {
    return null;
  }
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const [lng, lat] of ring) {
    minLng = Math.min(minLng, lng);
    minLat = Math.min(minLat, lat);
    maxLng = Math.max(maxLng, lng);
    maxLat = Math.max(maxLat, lat);
  }
  return [
    [minLng, minLat],
    [maxLng, maxLat],
  ];
}
