import { Polygon, Position } from 'geojson';
import {
  buildDraftGeometryPreview,
  buildPolygonDraftCollection,
  closedPolygonRing,
} from './polygon-draft';

const square: Position[] = [
  [8, 50],
  [8.001, 50],
  [8.001, 50.001],
  [8, 50.001],
];

// Same four points, but the 2nd and 3rd are swapped so the ring crosses itself.
const bowtie: Position[] = [
  [8, 50],
  [8.001, 50.001],
  [8.001, 50],
  [8, 50.001],
];

describe('buildPolygonDraftCollection', () => {
  it('returns an empty collection without vertices', () => {
    expect(buildPolygonDraftCollection([])).toEqual({
      type: 'FeatureCollection',
      features: [],
    });
  });

  it('renders a single vertex as an indexed point only', () => {
    const collection = buildPolygonDraftCollection([[8, 50]]);
    expect(collection.features).toHaveLength(1);
    expect(collection.features[0].geometry).toEqual({
      type: 'Point',
      coordinates: [8, 50],
    });
    expect(collection.features[0].properties).toEqual({
      vertexIndex: 0,
      invalid: false,
    });
  });

  it('adds the open line once there are two vertices, but no closing edge or fill', () => {
    const collection = buildPolygonDraftCollection(square.slice(0, 2));
    const types = collection.features.map((f) => f.geometry.type);
    expect(types).toEqual(['Point', 'Point', 'LineString']);
    expect(
      collection.features.some((f) => f.properties?.['closing'] === true),
    ).toBe(false);
  });

  it('adds a closing edge and a closed polygon fill from three vertices', () => {
    const collection = buildPolygonDraftCollection(square);
    const types = collection.features.map((f) => f.geometry.type);
    expect(types).toEqual([
      'Point',
      'Point',
      'Point',
      'Point',
      'LineString',
      'LineString',
      'Polygon',
    ]);
    const closing = collection.features.find(
      (f) => f.properties?.['closing'] === true,
    );
    expect(closing?.geometry).toEqual({
      type: 'LineString',
      coordinates: [square[3], square[0]],
    });
    const fill = collection.features.at(-1)!.geometry as Polygon;
    expect(fill.coordinates[0]).toEqual([...square, square[0]]);
    expect(
      collection.features.every((f) => f.properties?.['invalid'] === false),
    ).toBe(true);
  });

  it('flags every feature invalid when the ring self-intersects', () => {
    const collection = buildPolygonDraftCollection(bowtie);
    expect(collection.features.length).toBeGreaterThan(0);
    expect(
      collection.features.every((f) => f.properties?.['invalid'] === true),
    ).toBe(true);
  });
});

describe('closedPolygonRing', () => {
  it('repeats the first vertex at the end', () => {
    expect(closedPolygonRing(square)).toEqual([...square, square[0]]);
  });

  it('does not mutate the input', () => {
    const input = [...square];
    closedPolygonRing(input);
    expect(input).toEqual(square);
  });
});

describe('buildDraftGeometryPreview', () => {
  it('previews a point as one feature', () => {
    const preview = buildDraftGeometryPreview({
      type: 'Point',
      coordinates: [8, 50],
    });
    expect(preview.features).toHaveLength(1);
    expect(preview.features[0].geometry.type).toBe('Point');
  });

  it('adds one vertex point per ring vertex, without the closing duplicate', () => {
    const polygon: Polygon = {
      type: 'Polygon',
      coordinates: [closedPolygonRing(square)],
    };
    const preview = buildDraftGeometryPreview(polygon);
    expect(preview.features[0].geometry).toBe(polygon);
    const vertices = preview.features.slice(1).map((f) => f.geometry);
    expect(vertices).toEqual(
      square.map((coordinates) => ({ type: 'Point', coordinates })),
    );
  });

  it('copes with a polygon without rings', () => {
    const preview = buildDraftGeometryPreview({
      type: 'Polygon',
      coordinates: [],
    });
    expect(preview.features).toHaveLength(1);
  });
});
