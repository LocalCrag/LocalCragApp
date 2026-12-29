import { MapMarkerType } from '../enums/map-marker-type';
import { LoadingState } from '../enums/loading-state';
import { TopoImage } from './topo-image';

/** Keys of `topo_image_args` in server/src/webargs_schemas/topo_image_args.py. */
const TOPO_IMAGE_ARGS = ['description', 'image', 'mapMarkers', 'title'];
const MAP_MARKER_ARGS = ['description', 'id', 'lat', 'lng', 'name', 'type'];

const sentKeys = (body: object) =>
  Object.keys(JSON.parse(JSON.stringify(body))).sort();

const payload = {
  id: 't1',
  timeCreated: '2026-01-01T00:00:00',
  orderIndex: 4,
  image: { id: 'img', filename: 'topo.jpg', width: 800, height: 600 },
  title: 'Left side',
  description: '<p>Topo</p>',
  mapMarkers: [
    {
      id: 'm1',
      name: 'Topo',
      description: null,
      lat: 49.5,
      lng: 11.2,
      type: MapMarkerType.TOPO_IMAGE,
    },
  ],
  linePaths: [
    { id: 'lp1', path: [1, 2, 3, 4], tabuAreaIds: ['t1'], orderIndex: 0 },
  ],
  tabuAreas: [
    { id: 't1', path: [1, 1, 2, 2, 3, 1] },
    { id: 42, path: [] },
  ],
  publicationStatus: 'pending',
  createdById: 'u1',
  area: { id: 'a1', slug: 'a', name: 'A' },
};

describe('TopoImage', () => {
  it('deserializes the image, first marker, line paths and tabu areas', () => {
    const topoImage = TopoImage.deserialize(payload);
    expect(topoImage.orderIndex).toBe(4);
    expect(topoImage.image.id).toBe('img');
    expect(topoImage.mapMarker?.coordinates).toEqual({ lat: 49.5, lng: 11.2 });
    expect(topoImage.linePaths.map((p) => p.id)).toEqual(['lp1']);
    expect(topoImage.tabuAreas).toEqual([
      { id: 't1', path: [1, 1, 2, 2, 3, 1] },
    ]);
    expect(topoImage.publicationStatus).toBe('pending');
    expect(topoImage.createdById).toBe('u1');
    expect(topoImage.area.slug).toBe('a');
    expect(topoImage.loadingState).toBe(LoadingState.DEFAULT);
  });

  it('defaults optional fields', () => {
    const topoImage = TopoImage.deserialize({ id: 't1', image: payload.image });
    expect(topoImage.mapMarker).toBeNull();
    expect(topoImage.linePaths).toBeNull();
    expect(topoImage.tabuAreas).toEqual([]);
    expect(topoImage.publicationStatus).toBe('published');
    expect(topoImage.createdById).toBeNull();
    expect(topoImage.area).toBeNull();
  });

  it('round-trips into the body topo_image_args expects', () => {
    const body = TopoImage.serialize(TopoImage.deserialize(payload));
    expect(sentKeys(body)).toEqual(TOPO_IMAGE_ARGS);
    expect(body.image).toBe('img');
    expect(body.title).toBe('Left side');
    expect(body.mapMarkers).toHaveLength(1);
    expect(MAP_MARKER_ARGS).toEqual(
      expect.arrayContaining(sentKeys(body.mapMarkers[0])),
    );
  });

  it('sends an empty marker list without a marker', () => {
    const topoImage = TopoImage.deserialize({ ...payload, mapMarkers: [] });
    expect(TopoImage.serialize(topoImage).mapMarkers).toEqual([]);
  });
});
