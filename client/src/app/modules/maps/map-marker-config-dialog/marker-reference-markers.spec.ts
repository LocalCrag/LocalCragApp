import { MapMarkerType } from '../../../enums/map-marker-type';
import { MapMarker } from '../../../models/map-marker';
import { markerFormReferenceMarkers } from './marker-reference-markers';

function placed(id: string, name: string, lat: number, lng: number): MapMarker {
  const marker = new MapMarker();
  marker.id = id;
  marker.name = name;
  marker.type = MapMarkerType.PARKING;
  marker.coordinates = { lat, lng };
  return marker;
}

describe('markerFormReferenceMarkers', () => {
  const labelForType = (type: MapMarkerType) => type;

  it('uses crag names and skips the marker being edited', () => {
    const editing = placed('current', '', 50.1, 7.2);
    editing.type = MapMarkerType.CRAG;

    const features = [
      {
        geometry: { type: 'Point', coordinates: [7.2, 50.1] },
        properties: {
          id: 'current',
          name: 'Current crag',
          description: '',
          type: MapMarkerType.CRAG,
        },
      },
      {
        geometry: { type: 'Point', coordinates: [7.4, 50.3] },
        properties: {
          id: 'other',
          name: 'Other crag',
          description: '',
          type: MapMarkerType.CRAG,
        },
      },
    ];
    const markers = markerFormReferenceMarkers({
      features,
      localMarkers: [editing, placed('lot', 'Upper lot', 50.2, 7.3)],
      editing,
      gymMode: false,
      labelForType,
    });

    expect(markers).toEqual([
      { id: 'other', lat: 50.3, lng: 7.4, title: 'Other crag' },
      { id: 'lot', lat: 50.2, lng: 7.3, title: 'Upper lot' },
    ]);
  });

  it('hides parking in gym mode and names a marker from its type', () => {
    const features = [
      {
        geometry: { type: 'Point', coordinates: [7.4, 50.3] },
        properties: {
          id: 'park',
          name: '',
          description: '',
          type: MapMarkerType.PARKING,
        },
      },
      {
        geometry: { type: 'Point', coordinates: [7.5, 50.4] },
        properties: {
          id: 'sector',
          name: '',
          description: '',
          type: MapMarkerType.SECTOR,
        },
      },
    ];
    const markers = markerFormReferenceMarkers({
      features,
      localMarkers: [],
      gymMode: true,
      labelForType,
    });

    expect(markers).toEqual([
      { id: 'sector', lat: 50.4, lng: 7.5, title: 'SECTOR' },
    ]);
  });
});
