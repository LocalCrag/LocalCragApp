import { CoordinatesReferenceMarker } from '../../shared/forms/controls/coordinates/coordinates-reference-marker';
import { TopoImage } from '../../../models/topo-image';
import { isValidLatitude } from '../../../utility/validators/lat.validator';
import { isValidLongitude } from '../../../utility/validators/lng.validator';

/**
 * Placed topo images in one area, excluding the image currently being edited.
 * Images without a GPS marker or a preview URL are skipped.
 */
export function topoImageReferenceMarkers(
  images: readonly TopoImage[],
  excludeId?: string | null,
): CoordinatesReferenceMarker[] {
  const markers: CoordinatesReferenceMarker[] = [];
  for (const image of images) {
    if (excludeId && image.id === excludeId) {
      continue;
    }
    const coordinates = image.mapMarker?.coordinates;
    if (coordinates?.lat == null || coordinates.lng == null) {
      continue;
    }
    const lat = Number(coordinates.lat);
    const lng = Number(coordinates.lng);
    if (!isValidLatitude(lat) || !isValidLongitude(lng)) {
      continue;
    }
    const imageUrl =
      image.image?.thumbnailM ||
      image.image?.thumbnailS ||
      image.image?.path ||
      '';
    if (!imageUrl) {
      continue;
    }
    markers.push({
      id: image.id,
      lat,
      lng,
      imageUrl,
      title: image.title?.trim() ?? '',
    });
  }
  return markers;
}
