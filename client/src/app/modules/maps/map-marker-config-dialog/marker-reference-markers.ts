import { MapMarkerType } from '../../../enums/map-marker-type';
import { CoordinatesReferenceMarker } from '../../shared/forms/controls/coordinates/coordinates-reference-marker';
import { MapMarker } from '../../../models/map-marker';
import { isValidLatitude } from '../../../utility/validators/lat.validator';
import { isValidLongitude } from '../../../utility/validators/lng.validator';

/** Fields the picker needs from a map GeoJSON feature. */
export type MarkerFeatureProperties = {
  id?: string;
  name?: string | null;
  type: MapMarkerType;
};

const GYM_HIDDEN_TYPES = new Set<MapMarkerType>([
  MapMarkerType.PARKING,
  MapMarkerType.ACCESS_POINT,
]);

type MarkerFeature = {
  geometry: { coordinates: number[] };
  properties?: (MarkerFeatureProperties & Record<string, unknown>) | null;
};

/**
 * Faded pins for the marker dialog: other points on this crag, sector, or area,
 * plus unsaved points on the same form. The marker being edited is left out.
 */
export function markerFormReferenceMarkers(options: {
  features: readonly MarkerFeature[];
  localMarkers: readonly MapMarker[];
  editing?: MapMarker | null;
  gymMode: boolean;
  labelForType: (type: MapMarkerType) => string;
}): CoordinatesReferenceMarker[] {
  const seen = new Set<string>();
  const markers: CoordinatesReferenceMarker[] = [];
  const editingId = options.editing?.id ?? null;

  const add = (key: string, lat: number, lng: number, title: string) => {
    if (seen.has(key) || !isValidLatitude(lat) || !isValidLongitude(lng)) {
      return;
    }
    if (!title) {
      return;
    }
    seen.add(key);
    markers.push({ id: key, lat, lng, title });
  };

  for (const feature of options.features) {
    const properties = feature.properties;
    if (!properties || hiddenInGym(properties.type, options.gymMode)) {
      continue;
    }
    if (editingId && properties.id === editingId) {
      continue;
    }
    const [lng, lat] = feature.geometry.coordinates;
    const title = markerTitle(
      properties.name,
      properties.type,
      options.labelForType,
    );
    add(
      properties.id || `${properties.type}:${lng}:${lat}:${title}`,
      lat,
      lng,
      title,
    );
  }

  for (const marker of options.localMarkers) {
    if (marker === options.editing || (editingId && marker.id === editingId)) {
      continue;
    }
    if (hiddenInGym(marker.type, options.gymMode)) {
      continue;
    }
    const lat = Number(marker.coordinates?.lat);
    const lng = Number(marker.coordinates?.lng);
    const title = markerTitle(marker.name, marker.type, options.labelForType);
    add(
      marker.id || `local:${marker.type}:${lng}:${lat}:${title}`,
      lat,
      lng,
      title,
    );
  }

  return markers;
}

function hiddenInGym(type: MapMarkerType, gymMode: boolean): boolean {
  return gymMode && GYM_HIDDEN_TYPES.has(type);
}

function markerTitle(
  name: string | null | undefined,
  type: MapMarkerType,
  labelForType: (type: MapMarkerType) => string,
): string {
  const trimmed = name?.trim();
  return trimmed || labelForType(type);
}
