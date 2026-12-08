import { accuracyCircleFeature, ringBounds } from './accuracy-circle';

function distanceMeters(
  lng1: number,
  lat1: number,
  lng2: number,
  lat2: number,
): number {
  const earth = 6_378_137;
  const lat1Rad = (lat1 * Math.PI) / 180;
  const lat2Rad = (lat2 * Math.PI) / 180;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1Rad) * Math.cos(lat2Rad) * Math.sin(dLng / 2) ** 2;
  return 2 * earth * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

describe('accuracyCircleFeature', () => {
  const lng = 7.26605;
  const lat = 50.44438;

  it('draws a closed ring at the requested radius', () => {
    const feature = accuracyCircleFeature(lng, lat, 25);
    const ring = feature.geometry.coordinates[0];

    expect(ring.length).toBe(65);
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    for (const [pointLng, pointLat] of [
      ring[0],
      ring[16],
      ring[32],
      ring[48],
    ]) {
      expect(distanceMeters(lng, lat, pointLng, pointLat)).toBeCloseTo(25, 0);
    }
  });

  it('clamps a missing radius so the ring stays visible', () => {
    const ring = accuracyCircleFeature(lng, lat, 0).geometry.coordinates[0];

    expect(distanceMeters(lng, lat, ring[0][0], ring[0][1])).toBeGreaterThan(
      0.5,
    );
  });

  it('returns corners that contain the center', () => {
    const bounds = ringBounds(
      accuracyCircleFeature(lng, lat, 40).geometry.coordinates[0],
    );

    expect(bounds).not.toBeNull();
    expect(bounds![0][0]).toBeLessThan(lng);
    expect(bounds![0][1]).toBeLessThan(lat);
    expect(bounds![1][0]).toBeGreaterThan(lng);
    expect(bounds![1][1]).toBeGreaterThan(lat);
  });
});
