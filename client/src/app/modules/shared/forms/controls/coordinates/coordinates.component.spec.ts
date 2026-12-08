import { ApplicationInitStatus, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { Coordinates } from '../../../../../interfaces/coordinates.interface';
import { MapBaseLayer } from '../../../../../models/map-base-layer';
import { initialInstanceSettingsState } from '../../../../../ngrx/reducers/instance-settings.reducers';
import { GPS_PICKER_MAP_LOAD_TIMEOUT_MS } from '../../../../../utility/map/gps-map-load';
import { CoordinatesComponent } from './coordinates.component';
import { CoordinatesReferenceMarker } from './coordinates-reference-marker';
import {
  FakeMap,
  FakeMarker,
  FakePopup,
  FakeSource,
} from './gps-picker-maplibre.mock';

vi.mock('maplibre-gl', async () => {
  const mock = await import('./gps-picker-maplibre.mock');
  return { Map: mock.FakeMap, Marker: mock.FakeMarker, Popup: mock.FakePopup };
});

@Component({
  imports: [ReactiveFormsModule, CoordinatesComponent],
  template: `<lc-coordinates
    [formControl]="control"
    [referenceMarkers]="references"
  ></lc-coordinates>`,
})
class HostComponent {
  control = new FormControl<Coordinates | null>(null);
  references: CoordinatesReferenceMarker[] = [];
}

function position(
  latitude: number,
  longitude: number,
  accuracy: number,
): GeolocationPosition {
  return {
    coords: {
      latitude,
      longitude,
      accuracy,
      altitude: null,
      altitudeAccuracy: null,
      heading: null,
      speed: null,
      toJSON() {
        return {};
      },
    },
    timestamp: Date.now(),
    toJSON() {
      return {};
    },
  };
}

function topoLayer(): MapBaseLayer {
  return MapBaseLayer.deserialize({
    id: 'topo',
    name: 'Topo',
    styleUrl: 'https://tiles.example/style.json',
    topoDefault: true,
    rockExplorerDefault: true,
    defaultOverlayIds: [],
  });
}

describe('CoordinatesComponent', () => {
  const pending: PositionCallback[] = [];

  beforeEach(() => {
    pending.length = 0;
    FakeMap.instances = [];
    FakeMarker.instances = [];
    FakePopup.instances = [];
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (success: PositionCallback) => {
          pending.push(success);
        },
      },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'geolocation');
  });

  async function setup(
    mapBaseLayers: MapBaseLayer[] = [],
    initial: Coordinates | null = null,
    references: CoordinatesReferenceMarker[] = [],
  ) {
    await TestBed.configureTestingModule({
      imports: [
        HostComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: {
            en: {
              latLabel: 'Latitude',
              latPlaceholder: 'lat',
              invalidLat: 'Invalid latitude',
              lngLabel: 'Longitude',
              lngPlaceholder: 'lng',
              invalidLng: 'Invalid longitude',
              getCoordinatesPosition: 'Determine coordinates',
              coordinatesLoadedSuccessfullyWithAccuracyX:
                'Coordinates determined. Accuracy {{x}} m',
              coordinatesLoadedSuccessfullyWithAccuracyXTryingAccuracyImprovement:
                'Coordinates determined. Accuracy {{x}} m. Improving accuracy...',
              coordinatesCouldNotBeLoaded:
                'Coordinates could not be determined.',
              coordinatesMapLabel: 'Map with the determined position.',
              coordinatesReferenceImage: 'Existing topo image',
              coordinatesMapDragHintPlaced:
                'Drag the marker or click the map to correct the position.',
              coordinatesMapDragHint:
                'Drag the marker or click the map to correct the position. Accuracy {{x}} m.',
              coordinatesMapDragHintImproving:
                'Determining the position. Accuracy {{x}} m. Improving accuracy...',
            },
          },
          translocoConfig: {
            availableLangs: ['en'],
            defaultLang: 'en',
          },
        }),
      ],
      providers: [
        provideMockStore({
          initialState: {
            instanceSettings: {
              ...initialInstanceSettingsState,
              mapBaseLayers,
            },
          },
        }),
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;

    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.references = references;
    if (initial) {
      fixture.componentInstance.control.setValue(initial);
    }
    fixture.detectChanges();
    return fixture;
  }

  function locate(fixture: ComponentFixture<HostComponent>) {
    (
      fixture.nativeElement.querySelector(
        '#get-location-button',
      ) as HTMLButtonElement
    ).click();
  }

  function picker(
    fixture: ComponentFixture<HostComponent>,
  ): CoordinatesComponent {
    return fixture.debugElement.children[0].componentInstance;
  }

  it('shows the map when coordinates are already set', async () => {
    const fixture = await setup([topoLayer()], { lat: 50.44, lng: 7.26 });
    await Promise.resolve();
    fixture.detectChanges();

    const map = FakeMap.instances[0];
    map.emit('load');
    map.emit('data', { tile: { x: 1 } });
    fixture.detectChanges();

    expect(picker(fixture).showPickerMap()).toBe(true);
    expect(map.layers).not.toContain('gps-accuracy-fill');
    expect(FakeMarker.instances[0].lat).toBeCloseTo(50.44);
    expect(FakeMarker.instances[0].lng).toBeCloseTo(7.26);
    expect(fixture.nativeElement.textContent).toContain(
      'Drag the marker or click the map to correct the position.',
    );
    expect(fixture.nativeElement.textContent).not.toContain('Accuracy');
  });

  it('keeps stored coordinates without a map when no style is configured', async () => {
    const fixture = await setup([], { lat: 50.44, lng: 7.26 });
    await Promise.resolve();
    fixture.detectChanges();

    expect(picker(fixture).showPickerMap()).toBe(false);
    expect(
      fixture.nativeElement.querySelector('[data-cy=coordinates-map]'),
    ).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Accuracy');
  });

  it('shows faded markers for other topo images and a preview on hover', async () => {
    const fixture = await setup([topoLayer()], { lat: 50.44, lng: 7.26 }, [
      {
        id: 'west',
        lat: 50.45,
        lng: 7.27,
        imageUrl: 'https://images.example/west.jpg',
        title: 'West <face>',
      },
    ]);
    await Promise.resolve();
    fixture.detectChanges();

    const map = FakeMap.instances[0];
    map.emit('load');
    fixture.detectChanges();

    const reference = FakeMarker.instances.find((marker) =>
      marker.getElement().classList.contains('coordinates-reference-marker'),
    );
    const selected = FakeMarker.instances.find(
      (marker) =>
        marker.color === '#1d4ed8' &&
        !marker.getElement().classList.contains('coordinates-reference-marker'),
    );
    expect(reference?.color).toBe('#1d4ed8');
    expect(reference?.opacity).toBe('0.6');
    expect(reference?.lat).toBeCloseTo(50.45);
    expect(reference?.lng).toBeCloseTo(7.27);
    expect(selected?.lat).toBeCloseTo(50.44);

    reference?.getElement().dispatchEvent(new MouseEvent('mouseenter'));
    const popup = FakePopup.instances[0];
    const preview = popup.content as HTMLElement;
    expect(popup.added).toBe(true);
    expect(preview.querySelector('img')?.getAttribute('src')).toBe(
      'https://images.example/west.jpg',
    );
    expect(preview.textContent).toContain('West <face>');

    reference?.getElement().dispatchEvent(new MouseEvent('click'));
    expect(fixture.componentInstance.control.value).toEqual({
      lat: 50.44,
      lng: 7.26,
    });
  });

  it('shows a title popup for a reference marker without an image', async () => {
    const fixture = await setup([topoLayer()], { lat: 50.44, lng: 7.26 }, [
      {
        id: 'other-crag',
        lat: 50.45,
        lng: 7.27,
        title: 'Brione <north>',
      },
    ]);
    await Promise.resolve();
    fixture.detectChanges();

    const map = FakeMap.instances[0];
    map.emit('load');
    fixture.detectChanges();

    const reference = FakeMarker.instances.find((marker) =>
      marker.getElement().classList.contains('coordinates-reference-marker'),
    );
    reference?.getElement().dispatchEvent(new MouseEvent('mouseenter'));

    const popup = FakePopup.instances[0];
    const preview = popup.content as HTMLElement;
    expect(popup.added).toBe(true);
    expect(preview.textContent).toContain('Brione <north>');
    expect(preview.querySelector('img')).toBeNull();
  });

  it('opens the map on other topo images before this one has a position', async () => {
    const fixture = await setup([topoLayer()], null, [
      {
        id: 'west',
        lat: 50.45,
        lng: 7.27,
        imageUrl: 'https://images.example/west.jpg',
        title: 'West',
      },
      {
        id: 'east',
        lat: 50.46,
        lng: 7.28,
        imageUrl: 'https://images.example/east.jpg',
        title: 'East',
      },
    ]);
    await Promise.resolve();
    fixture.detectChanges();

    const map = FakeMap.instances[0];
    map.emit('load');
    fixture.detectChanges();

    expect(picker(fixture).showPickerMap()).toBe(true);
    expect(map.fitCount).toBe(1);
    expect(
      FakeMarker.instances.filter((marker) =>
        marker.getElement().classList.contains('coordinates-reference-marker'),
      ),
    ).toHaveLength(2);
    expect(
      FakeMarker.instances.some(
        (marker) =>
          !marker
            .getElement()
            .classList.contains('coordinates-reference-marker'),
      ),
    ).toBe(false);

    map.emit('click', { lngLat: { lng: 7.275, lat: 50.455 } });
    fixture.detectChanges();

    expect(fixture.componentInstance.control.value).toEqual({
      lat: 50.455,
      lng: 7.275,
    });
    expect(
      FakeMarker.instances.some((marker) => marker.color === '#1d4ed8'),
    ).toBe(true);
    expect(map.fitCount).toBe(1);
  });

  it('shows the accuracy text when no map style is configured', async () => {
    const fixture = await setup();

    locate(fixture);
    pending[0](position(50.44438, 7.26605, 4));
    fixture.detectChanges();

    expect(fixture.componentInstance.control.value).toEqual({
      lat: 50.44438,
      lng: 7.26605,
    });
    expect(picker(fixture).showPickerMap()).toBe(false);
    expect(fixture.nativeElement.textContent).toContain(
      'Coordinates determined. Accuracy 4 m',
    );
    expect(
      fixture.nativeElement.querySelector('[data-cy="coordinates-map"]'),
    ).toBeNull();
  });

  it('shows a draggable marker and keeps it when a better fix arrives', async () => {
    const fixture = await setup([topoLayer()]);

    locate(fixture);
    pending[0](position(50.1, 7.2, 30));
    fixture.detectChanges();

    const map = FakeMap.instances[0];
    map.emit('load');
    map.emit('data', { tile: { x: 1 } });
    fixture.detectChanges();

    expect(picker(fixture).showPickerMap()).toBe(true);
    expect(map.layers).toEqual(['gps-accuracy-fill', 'gps-accuracy-line']);
    expect(fixture.nativeElement.textContent).toContain(
      'Determining the position. Accuracy 30 m. Improving accuracy...',
    );
    expect(fixture.nativeElement.textContent).not.toContain(
      'Coordinates determined',
    );

    const marker = FakeMarker.instances[0];
    expect(marker.draggable).toBe(false);
    expect(marker.lat).toBeCloseTo(50.1);
    expect(marker.lng).toBeCloseTo(7.2);

    const fitsAfterLoad = map.fitCount;
    expect(fitsAfterLoad).toBeGreaterThan(0);

    const latInput = fixture.nativeElement.querySelector(
      '[data-cy="lat"]',
    ) as HTMLInputElement;
    latInput.focus();
    latInput.blur();
    expect(map.fitCount).toBe(fitsAfterLoad);
    expect(map.panCount).toBe(0);

    marker.setLngLat([7.3, 50.2]);
    marker.emit('dragend');
    map.emit('click', { lngLat: { lng: 7.4, lat: 50.3 } });
    fixture.detectChanges();

    expect(fixture.componentInstance.control.value).toEqual({
      lat: 50.1,
      lng: 7.2,
    });
    expect(marker.lat).toBeCloseTo(50.1);
    expect(marker.lng).toBeCloseTo(7.2);
    expect(map.fitCount).toBe(fitsAfterLoad);

    pending[1](position(49, 8, 4));
    fixture.detectChanges();

    expect(picker(fixture).positionLoading()).toBe(false);
    expect(marker.draggable).toBe(true);
    expect(fixture.componentInstance.control.value).toEqual({
      lat: 49,
      lng: 8,
    });
    expect(marker.lat).toBeCloseTo(49);
    expect(marker.lng).toBeCloseTo(8);

    const fitsAfterFix = map.fitCount;
    map.emit('click', { lngLat: { lng: 7.4, lat: 50.3 } });
    fixture.detectChanges();

    expect(fixture.componentInstance.control.value).toEqual({
      lat: 50.3,
      lng: 7.4,
    });
    expect(marker.lat).toBeCloseTo(50.3);
    expect(marker.lng).toBeCloseTo(7.4);
    expect(map.fitCount).toBe(fitsAfterFix);
    const ring = (
      (map.getSource('gps-accuracy') as FakeSource).data as {
        geometry: { coordinates: number[][][] };
      }
    ).geometry.coordinates[0];
    const averageLng =
      ring.reduce((sum, point) => sum + point[0], 0) / ring.length;
    const averageLat =
      ring.reduce((sum, point) => sum + point[1], 0) / ring.length;
    expect(averageLng).toBeCloseTo(8, 1);
    expect(averageLat).toBeCloseTo(49, 1);
  });

  it('falls back to the accuracy text when the style cannot be fetched', async () => {
    const fixture = await setup([topoLayer()]);

    locate(fixture);
    pending[0](position(50.1, 7.2, 4));
    FakeMap.instances[0].emit('error', {
      error: { message: 'Failed to fetch', status: 0 },
    });
    fixture.detectChanges();

    expect(picker(fixture).showPickerMap()).toBe(false);
    expect(FakeMap.instances[0].removed).toBe(true);
    expect(fixture.nativeElement.textContent).toContain(
      'Coordinates determined. Accuracy 4 m',
    );
  });

  it('falls back when map tiles never arrive', async () => {
    vi.useFakeTimers();
    const fixture = await setup([topoLayer()]);

    locate(fixture);
    pending[0](position(50.1, 7.2, 4));
    const map = FakeMap.instances[0];
    map.emit('load');
    map.emit('error', { sourceId: 'topo', error: { status: 0 } });
    await vi.advanceTimersByTimeAsync(GPS_PICKER_MAP_LOAD_TIMEOUT_MS);
    fixture.detectChanges();

    expect(picker(fixture).showPickerMap()).toBe(false);
    expect(map.removed).toBe(true);
    expect(fixture.nativeElement.textContent).toContain(
      'Coordinates determined. Accuracy 4 m',
    );
  });

  it('shows the error alert when geolocation fails', async () => {
    const fixture = await setup([topoLayer()]);
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (
          _success: PositionCallback,
          error: PositionErrorCallback,
        ) => {
          error({
            code: 1,
            message: 'denied',
            PERMISSION_DENIED: 1,
            POSITION_UNAVAILABLE: 2,
            TIMEOUT: 3,
          } as GeolocationPositionError);
        },
      },
    });

    locate(fixture);
    fixture.detectChanges();

    expect(picker(fixture).showPickerMap()).toBe(false);
    expect(fixture.nativeElement.textContent).toContain(
      'Coordinates could not be determined.',
    );
  });
});
