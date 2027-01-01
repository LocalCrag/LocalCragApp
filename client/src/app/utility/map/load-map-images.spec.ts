import { Map as MaplibreMap } from 'maplibre-gl';
import { loadMapImages } from './load-map-images';

class FakeImage {
  static instances: FakeImage[] = [];
  onload: () => void;
  onerror: () => void;
  src: string;

  constructor() {
    FakeImage.instances.push(this);
  }
}

/**
 * Mirrors the parts of a MapLibre map the loader uses. Like the real map,
 * `hasImage` and `addImage` throw once the map was removed.
 */
function fakeMap() {
  const images = new Set<string>();
  const map = {
    _removed: false,
    hasImage: vi.fn((name: string) => {
      if (map._removed) {
        throw new TypeError(
          "Cannot read properties of undefined (reading 'getImage')",
        );
      }
      return images.has(name);
    }),
    addImage: vi.fn((name: string) => {
      if (map._removed) {
        throw new TypeError(
          "Cannot read properties of undefined (reading 'addImage')",
        );
      }
      images.add(name);
    }),
  };
  return map;
}

describe('loadMapImages', () => {
  beforeEach(() => {
    FakeImage.instances = [];
    vi.stubGlobal('Image', FakeImage);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('adds the loaded images and resolves', async () => {
    const map = fakeMap();
    const done = loadMapImages(map as unknown as MaplibreMap, [
      { name: 'rock', path: 'rock.svg' },
      { name: 'info', path: 'info.svg' },
    ]);

    FakeImage.instances.forEach((img) => img.onload());

    await expect(done).resolves.toBeUndefined();
    expect(map.addImage).toHaveBeenCalledTimes(2);
  });

  it('rejects when an image fails to load', async () => {
    const map = fakeMap();
    const done = loadMapImages(map as unknown as MaplibreMap, [
      { name: 'rock', path: 'rock.svg' },
    ]);

    FakeImage.instances[0].onerror();

    await expect(done).rejects.toThrow('Failed to load map image: rock.svg');
  });

  it('does not touch a map that was removed while the images loaded', async () => {
    const map = fakeMap();
    const settled = vi.fn();
    loadMapImages(map as unknown as MaplibreMap, [
      { name: 'rock', path: 'rock.svg' },
    ]).then(settled, settled);

    map._removed = true;
    expect(() => FakeImage.instances[0].onload()).not.toThrow();
    await Promise.resolve();

    expect(map.addImage).not.toHaveBeenCalled();
    // Callers add sources and layers when the promise resolves, which would
    // throw on a removed map as well, so the promise stays pending.
    expect(settled).not.toHaveBeenCalled();
  });
});
