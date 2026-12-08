import { File } from '../../../models/file';
import { MapMarker } from '../../../models/map-marker';
import { TopoImage } from '../../../models/topo-image';
import { topoImageReferenceMarkers } from './topo-image-reference-markers';

function placedImage(
  id: string,
  lat: number | null,
  lng: number | null,
  title = '',
  thumbnail = '/thumb.jpg',
): TopoImage {
  const image = new TopoImage();
  image.id = id;
  image.title = title;
  image.image = new File();
  image.image.thumbnailM = thumbnail;
  if (lat != null && lng != null) {
    image.mapMarker = new MapMarker();
    image.mapMarker.coordinates = { lat, lng };
  }
  return image;
}

describe('topoImageReferenceMarkers', () => {
  it('keeps other placed images and skips the one being edited', () => {
    const markers = topoImageReferenceMarkers(
      [
        placedImage('current', 50.1, 7.2, 'Current'),
        placedImage('west', 50.2, 7.3, '  West face  '),
        placedImage('none', null, null, 'No pin'),
      ],
      'current',
    );

    expect(markers).toEqual([
      {
        id: 'west',
        lat: 50.2,
        lng: 7.3,
        imageUrl: '/thumb.jpg',
        title: 'West face',
      },
    ]);
  });
});
