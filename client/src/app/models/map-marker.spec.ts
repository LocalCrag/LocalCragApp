import { MapMarkerType } from '../enums/map-marker-type';
import { MapMarker } from './map-marker';

/** Keys of `map_marker_args` in server/src/webargs_schemas/map_marker_args.py. */
const MAP_MARKER_ARGS = ['description', 'id', 'lat', 'lng', 'name', 'type'];

describe('MapMarker', () => {
  const payload = {
    id: 'mm1',
    timeCreated: '2026-01-02T10:00:00',
    name: 'Parking',
    description: 'Free',
    lat: 49.7,
    lng: 11.3,
    type: MapMarkerType.PARKING,
    customIcon: 'legacy-icon',
    color: '#ff0000',
  };

  it('deserializes the coordinates', () => {
    const marker = MapMarker.deserialize(payload);

    expect(marker.coordinates).toEqual({ lat: 49.7, lng: 11.3 });
    expect(marker.type).toBe(MapMarkerType.PARKING);
  });

  it('serializes exactly the keys map_marker_args accepts', () => {
    const marker = Object.assign(MapMarker.deserialize(payload), {
      customIcon: 'legacy-icon',
      color: '#ff0000',
    });

    const body = MapMarker.serialize(marker);

    expect(Object.keys(body).sort()).toEqual(MAP_MARKER_ARGS);
    expect(body).toEqual({
      id: 'mm1',
      name: 'Parking',
      description: 'Free',
      lat: 49.7,
      lng: 11.3,
      type: MapMarkerType.PARKING,
    });
  });
});
