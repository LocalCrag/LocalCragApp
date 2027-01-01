import type { Mock } from 'vitest';
import { DestroyRef, signal } from '@angular/core';
import { Feature, Point } from 'geojson';
import { MapLayerMouseEvent } from 'maplibre-gl';
import { Subject, of, throwError } from 'rxjs';
import { GalleryImage } from '../../../models/gallery-image';
import { ObjectType } from '../../../models/object';
import { RockExplorerFeature } from '../../../models/rock-explorer-feature';
import { GalleryService } from '../../../services/crud/gallery.service';
import { RockExplorerPendingImageService } from '../offline/rock-explorer-pending-image.service';
import { RockExplorerUiService } from '../rock-explorer-ui.service';
import {
  RockExplorerImageLocations,
  RockExplorerImageLocationsHost,
} from './rock-explorer-image-locations';
import { RockExplorerMapLayers } from './rock-explorer-map-layers';
import { ROCK_EXPLORER_SOURCES } from './rock-explorer-map.constants';

const popups = vi.hoisted(() => {
  class FakePopup {
    static instances: FakePopup[] = [];
    html = '';
    lngLat: unknown = null;
    removed = false;
    private element = document.createElement('div');

    constructor() {
      FakePopup.instances.push(this);
    }

    setLngLat(lngLat: unknown) {
      this.lngLat = lngLat;
      return this;
    }

    setHTML(html: string) {
      this.html = html;
      this.element.innerHTML = html;
      return this;
    }

    addTo() {
      this.removed = false;
      return this;
    }

    getElement() {
      return this.element;
    }

    remove() {
      this.removed = true;
    }
  }
  return { FakePopup };
});

vi.mock('maplibre-gl', () => ({ Popup: popups.FakePopup }));

function galleryImage(
  id: string,
  overrides: Partial<{
    lat: number | null;
    lng: number | null;
    image: Partial<GalleryImage['image']> | null;
    description: string | null;
  }> = {},
): GalleryImage {
  return {
    id,
    lat: 50,
    lng: 8,
    description: null,
    image: { thumbnailM: `${id}_m.jpg`, thumbnailS: '', path: `${id}.jpg` },
    ...overrides,
  } as unknown as GalleryImage;
}

function editing(id: string): RockExplorerFeature {
  const feature = new RockExplorerFeature();
  feature.id = id;
  return feature;
}

function pointEvent(
  coordinates: [number, number],
  properties: Record<string, unknown>,
): MapLayerMouseEvent {
  return {
    features: [
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates },
        properties,
      },
    ],
  } as unknown as MapLayerMouseEvent;
}

describe('RockExplorerImageLocations', () => {
  let host: RockExplorerImageLocationsHost & {
    gallery: {
      editMode: ReturnType<typeof signal<boolean>>;
      images: ReturnType<typeof signal<GalleryImage[]>>;
      getGeotaggedMapFeatures: Mock<() => Feature[]>;
      openGalleryById: Mock<(id: string) => void>;
    } | null;
    activeTab: string;
  };
  let map: {
    getZoom: ReturnType<typeof vi.fn>;
    flyTo: ReturnType<typeof vi.fn>;
    easeTo: ReturnType<typeof vi.fn>;
    getCanvas: () => { style: { cursor: string } };
    getSource: ReturnType<typeof vi.fn>;
    canvas: { style: { cursor: string } };
  };
  let imageSource: {
    getClusterExpansionZoom: ReturnType<typeof vi.fn>;
    getClusterLeaves: ReturnType<typeof vi.fn>;
  };
  let setImageLocations: ReturnType<typeof vi.fn>;
  let getGalleryImages: ReturnType<typeof vi.fn>;
  let listAllGpsPins: ReturnType<typeof vi.fn>;
  let locations: RockExplorerImageLocations;
  let editingFeature: ReturnType<typeof signal<RockExplorerFeature | null>>;
  let drawMode: ReturnType<typeof signal<string>>;

  beforeEach(() => {
    popups.FakePopup.instances = [];
    imageSource = {
      getClusterExpansionZoom: vi.fn().mockResolvedValue(15),
      getClusterLeaves: vi.fn(),
    };
    const canvas = { style: { cursor: 'pointer' } };
    map = {
      canvas,
      getZoom: vi.fn().mockReturnValue(12),
      flyTo: vi.fn(),
      easeTo: vi.fn(),
      getCanvas: () => canvas,
      getSource: vi.fn((id: string) =>
        id === ROCK_EXPLORER_SOURCES.imageLocations ? imageSource : undefined,
      ),
    };
    setImageLocations = vi.fn();
    editingFeature = signal<RockExplorerFeature | null>(editing('f1'));
    drawMode = signal('select');
    host = {
      map: map as unknown as RockExplorerImageLocationsHost['map'],
      layers: { setImageLocations } as unknown as RockExplorerMapLayers,
      ui: { editingFeature, drawMode } as unknown as RockExplorerUiService,
      destroyRef: {
        onDestroy: () => () => undefined,
      } as unknown as DestroyRef,
      cdr: { markForCheck: vi.fn() } as never,
      isMapOverlayInteractionActive: false,
      isDraggingVertex: false,
      isPolygonToolActive: () => false,
      gallery: null,
      activeTab: 'info',
      getPanelGallery: () => host.gallery,
      getPanelActiveTab: () => host.activeTab,
      setPanelActiveTab: (tab: string) => {
        host.activeTab = tab;
      },
    };
    getGalleryImages = vi.fn();
    listAllGpsPins = vi.fn().mockResolvedValue([]);
    locations = new RockExplorerImageLocations(
      host,
      { getGalleryImages } as unknown as GalleryService,
      { listAllGpsPins } as unknown as RockExplorerPendingImageService,
    );
  });

  function lastPublished(): Feature<Point>[] {
    return setImageLocations.mock.lastCall![0].features;
  }

  function addGallery(overrides: Partial<NonNullable<typeof host.gallery>>) {
    host.gallery = {
      editMode: signal(false),
      images: signal<GalleryImage[]>([]),
      getGeotaggedMapFeatures: vi.fn<() => Feature[]>().mockReturnValue([]),
      openGalleryById: vi.fn<(id: string) => void>(),
      ...overrides,
    };
    return host.gallery;
  }

  describe('loadFeature', () => {
    it('requests gallery images tagged with the feature', () => {
      getGalleryImages.mockReturnValue(of({ items: [] }));
      locations.loadFeature('f1');
      expect(getGalleryImages).toHaveBeenCalledWith({
        page: 1,
        per_page: 100,
        'tag-object-type': ObjectType.RockExplorerFeature,
        'tag-object-id': 'f1',
      });
    });

    it('publishes geotagged images and skips ones without coordinates or file', () => {
      getGalleryImages.mockReturnValue(
        of({
          items: [
            galleryImage('a', { description: 'Overhang' }),
            galleryImage('b', { lat: null }),
            galleryImage('c', { image: null }),
            galleryImage('d', {
              image: { thumbnailM: '', thumbnailS: 'd_s.jpg', path: 'd.jpg' },
            }),
          ],
        }),
      );
      locations.loadFeature('f1');
      const published = lastPublished();
      expect(published.map((f) => f.properties)).toEqual([
        {
          galleryImageId: 'a',
          thumbnailUrl: 'a_m.jpg',
          description: 'Overhang',
        },
        { galleryImageId: 'd', thumbnailUrl: 'd_s.jpg', description: '' },
      ]);
      expect(published[0].geometry.coordinates).toEqual([8, 50]);
      expect(locations.data.features).toHaveLength(2);
    });

    it('ignores a response for a feature that is no longer open', () => {
      const response = new Subject<{ items: GalleryImage[] }>();
      getGalleryImages.mockReturnValue(response);
      locations.loadFeature('f1');
      editingFeature.set(editing('f2'));
      response.next({ items: [galleryImage('a')] });
      expect(setImageLocations).not.toHaveBeenCalled();
    });

    it('ignores a response superseded by a newer request', () => {
      const first = new Subject<{ items: GalleryImage[] }>();
      getGalleryImages
        .mockReturnValueOnce(first)
        .mockReturnValueOnce(of({ items: [] }));
      locations.loadFeature('f1');
      locations.loadFeature('f1');
      setImageLocations.mockClear();
      first.next({ items: [galleryImage('a')] });
      expect(setImageLocations).not.toHaveBeenCalled();
    });

    it('keeps live gallery previews while the gallery is in edit mode', () => {
      const preview: Feature = {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [9, 51] },
        properties: { galleryImageId: 'live' },
      };
      addGallery({
        editMode: signal(true),
        getGeotaggedMapFeatures: vi
          .fn<() => Feature[]>()
          .mockReturnValue([preview]),
      });
      getGalleryImages.mockReturnValue(of({ items: [galleryImage('a')] }));
      locations.loadFeature('f1');
      expect(lastPublished()).toEqual([preview]);
    });

    it('clears the feature dots when loading fails', () => {
      locations.setFeatureCollection({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [1, 1] },
            properties: {},
          },
        ],
      });
      getGalleryImages.mockReturnValue(throwError(() => new Error('boom')));
      locations.loadFeature('f1');
      expect(lastPublished()).toEqual([]);
    });
  });

  it('combines feature, pending and live pins and clears them independently', async () => {
    getGalleryImages.mockReturnValue(of({ items: [galleryImage('a')] }));
    locations.loadFeature('f1');
    listAllGpsPins.mockResolvedValue([
      { id: 'p1', localId: 'L1', lat: 51, lng: 9 },
    ]);
    await locations.refreshDraftPins();
    locations.appendLivePin(52, 10);

    expect(lastPublished().map((f) => f.geometry.coordinates)).toEqual([
      [8, 50],
      [9, 51],
      [10, 52],
    ]);
    expect(lastPublished()[1].properties).toMatchObject({
      pendingImageId: 'p1',
      localId: 'L1',
      draftImage: true,
    });
    expect(lastPublished()[2].properties).toMatchObject({
      draftImage: true,
      liveUpload: true,
    });

    locations.clearFeature();
    expect(lastPublished().map((f) => f.geometry.coordinates)).toEqual([
      [9, 51],
      [10, 52],
    ]);

    locations.clearLivePins();
    expect(lastPublished().map((f) => f.geometry.coordinates)).toEqual([
      [9, 51],
    ]);
  });

  it('treats a failing pending-image store as no draft pins', async () => {
    listAllGpsPins.mockRejectedValue(new Error('idb'));
    await locations.refreshDraftPins();
    expect(lastPublished()).toEqual([]);
  });

  it('marks a live pin with the local draft it belongs to', () => {
    locations.appendLivePin(52, 10, 'L1');
    expect(lastPublished()[0].properties).toMatchObject({
      localId: 'L1',
      liveUpload: true,
    });
  });

  it('re-pushes the current collection after layers are rebuilt', () => {
    locations.appendLivePin(1, 2);
    setImageLocations.mockClear();
    locations.reattachToLayers();
    expect(setImageLocations).toHaveBeenCalledWith(locations.data);
  });

  describe('onGalleryImagesLoaded', () => {
    it('does nothing without a gallery or with an empty gallery', () => {
      locations.onGalleryImagesLoaded();
      addGallery({});
      locations.onGalleryImagesLoaded();
      expect(setImageLocations).not.toHaveBeenCalled();
    });

    it('refreshes from the gallery once it has images', () => {
      const gallery = addGallery({
        images: signal([galleryImage('a')]),
      });
      locations.onGalleryImagesLoaded();
      expect(gallery.getGeotaggedMapFeatures).toHaveBeenCalled();
      expect(setImageLocations).toHaveBeenCalled();
    });
  });

  it('flies to coordinates with at least zoom 17', () => {
    locations.focusCoordinates({ lat: 50, lng: 8 });
    expect(map.flyTo).toHaveBeenCalledWith({
      center: [8, 50],
      zoom: 17,
      duration: 700,
    });
    map.getZoom.mockReturnValue(19);
    locations.focusCoordinates({ lat: 50, lng: 8 });
    expect(map.flyTo.mock.lastCall![0].zoom).toBe(19);
  });

  describe('onClick', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('is ignored outside of select mode or during overlay interactions', () => {
      drawMode.set('polygon');
      locations.onClick(pointEvent([8, 50], { cluster_id: 1 }));
      drawMode.set('select');
      host.isMapOverlayInteractionActive = true;
      locations.onClick(pointEvent([8, 50], { cluster_id: 1 }));
      expect(locations.consumingClick).toBe(false);
      expect(map.getSource).not.toHaveBeenCalled();
    });

    it('expands a cluster and consumes the rest of the click', async () => {
      locations.onClick(pointEvent([8, 50], { cluster_id: 7 }));
      expect(locations.consumingClick).toBe(true);
      await vi.advanceTimersByTimeAsync(0);
      expect(imageSource.getClusterExpansionZoom).toHaveBeenCalledWith(7);
      expect(map.easeTo).toHaveBeenCalledWith({ center: [8, 50], zoom: 15 });
      expect(locations.consumingClick).toBe(false);
    });

    it('pins an escaped thumbnail popup that opens the gallery image', async () => {
      const gallery = addGallery({});
      locations.onClick(
        pointEvent([8, 50], {
          galleryImageId: 'g1',
          thumbnailUrl: 'thumb.jpg',
          description: '<script>x</script>',
        }),
      );
      expect(locations.consumingClick).toBe(true);
      const popup = popups.FakePopup.instances[0];
      expect(popup.lngLat).toEqual([8, 50]);
      expect(popup.html).toContain('&lt;script&gt;x&lt;/script&gt;');
      expect(popup.html).not.toContain('<script>');

      popup
        .getElement()
        .querySelector<HTMLElement>(
          '.rock-explorer-image-hover-popup__image-btn',
        )!
        .click();
      expect(host.activeTab).toBe('images');
      expect(gallery.openGalleryById).toHaveBeenCalledWith('g1');
      expect(popup.removed).toBe(true);

      await vi.advanceTimersByTimeAsync(0);
      expect(locations.consumingClick).toBe(false);
    });
  });

  describe('hover', () => {
    it('shows the first leaf of a hovered cluster with a count badge', async () => {
      imageSource.getClusterLeaves.mockResolvedValue([
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [8, 50] },
          properties: { galleryImageId: 'leaf', thumbnailUrl: 'leaf.jpg' },
        },
      ]);
      locations.onMouseMove(
        pointEvent([8, 50], { cluster_id: 3, point_count: 4 }),
      );
      await Promise.resolve();
      await Promise.resolve();
      expect(imageSource.getClusterLeaves).toHaveBeenCalledWith(3, 1, 0);
      expect(popups.FakePopup.instances[0].html).toContain('>4</span>');
    });

    it('drops a stale cluster hover when the pointer moved to a single image', async () => {
      let resolveLeaves!: (leaves: Feature[]) => void;
      imageSource.getClusterLeaves.mockReturnValue(
        new Promise<Feature[]>((resolve) => {
          resolveLeaves = resolve;
        }),
      );
      locations.onMouseMove(
        pointEvent([8, 50], { cluster_id: 3, point_count: 4 }),
      );
      locations.onMouseMove(
        pointEvent([9, 51], { galleryImageId: 'single', thumbnailUrl: 's' }),
      );
      resolveLeaves([
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [8, 50] },
          properties: { galleryImageId: 'leaf', thumbnailUrl: 'leaf.jpg' },
        },
      ]);
      await Promise.resolve();
      await Promise.resolve();
      const popup = popups.FakePopup.instances[0];
      expect(popup.lngLat).toEqual([9, 51]);
      expect(popup.html).not.toContain('leaf.jpg');
    });

    it('does not hover while a polygon tool is active', () => {
      host.isPolygonToolActive = () => true;
      locations.onMouseMove(
        pointEvent([9, 51], { galleryImageId: 'single', thumbnailUrl: 's' }),
      );
      expect(popups.FakePopup.instances).toHaveLength(0);
    });

    it('resets the cursor on leave unless a drag or pick is active', () => {
      locations.onMouseLeave();
      expect(map.canvas.style.cursor).toBe('');
      map.canvas.style.cursor = 'grabbing';
      host.isDraggingVertex = true;
      locations.onMouseLeave();
      expect(map.canvas.style.cursor).toBe('grabbing');
    });
  });
});
