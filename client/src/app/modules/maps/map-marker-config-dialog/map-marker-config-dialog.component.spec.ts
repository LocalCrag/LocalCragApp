import { ApplicationInitStatus } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { of } from 'rxjs';
import { MapMarkerType } from '../../../enums/map-marker-type';
import { MapMarker } from '../../../models/map-marker';
import { initialDeviceState } from '../../../ngrx/reducers/device.reducers';
import { initialInstanceSettingsState } from '../../../ngrx/reducers/instance-settings.reducers';
import { MapsService } from '../../../services/crud/maps.service';
import { MapMarkerConfigDialogComponent } from './map-marker-config-dialog.component';

vi.mock('maplibre-gl', async () => {
  const mock =
    await import('../../shared/forms/controls/coordinates/gps-picker-maplibre.mock');
  return {
    Map: mock.FakeMap,
    Marker: mock.FakeMarker,
    Popup: mock.FakePopup,
  };
});

describe('MapMarkerConfigDialogComponent', () => {
  let fixture: ComponentFixture<MapMarkerConfigDialogComponent>;
  let component: MapMarkerConfigDialogComponent;
  let emitted: MapMarker[];

  beforeEach(async () => {
    // The dialog logic is under test, not the portaled map and editor.
    TestBed.overrideComponent(MapMarkerConfigDialogComponent, {
      set: { template: '', imports: [] },
    });
    await TestBed.configureTestingModule({
      imports: [
        MapMarkerConfigDialogComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {}, 'maps/en': {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({
          initialState: { instanceSettings: initialInstanceSettingsState },
        }),
        {
          provide: MapsService,
          useValue: {
            getMarkersGeoJSON: () =>
              of({ type: 'FeatureCollection', features: [] }),
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(MapMarkerConfigDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    emitted = [];
    component.newMarker.subscribe((marker) => emitted.push(marker));
  });

  it('refuses to add a marker without coordinates', () => {
    component.open();
    component.mapMarkerForm.patchValue({ type: MapMarkerType.PARKING });
    component.save();

    expect(emitted).toEqual([]);
    expect(component.coordinatesMissing()).toBe(true);
    expect(component.isOpen()).toBe(true);
  });

  it('adds the marker once coordinates are set', () => {
    component.open();
    component.mapMarkerForm.patchValue({ type: MapMarkerType.PARKING });
    component.save();
    component.mapMarkerForm.patchValue({ coordinates: { lat: 50, lng: 8 } });
    expect(component.coordinatesMissing()).toBe(false);
    component.save();

    expect(emitted.length).toBe(1);
    expect(emitted[0].coordinates).toEqual({ lat: 50, lng: 8 });
    expect(MapMarker.serialize(emitted[0]).lat).toBe(50);
    expect(component.isOpen()).toBe(false);
  });

  it('does not write empty coordinates into a stored marker', () => {
    const stored = Object.assign(new MapMarker(), {
      id: 'marker-1',
      type: MapMarkerType.PARKING,
      coordinates: { lat: 50, lng: 8 },
    });
    component.open(stored);
    component.mapMarkerForm.patchValue({ coordinates: null });
    component.save();

    expect(stored.coordinates).toEqual({ lat: 50, lng: 8 });
    expect(component.coordinatesMissing()).toBe(true);
  });

  it('clears the hint when the dialog is opened again', () => {
    component.open();
    component.mapMarkerForm.patchValue({ type: MapMarkerType.PARKING });
    component.save();
    component.close();
    component.open();

    expect(component.coordinatesMissing()).toBe(false);
  });
});

describe('MapMarkerConfigDialogComponent rendered', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body
      .querySelectorAll('.cdk-overlay-container')
      .forEach((element) => element.remove());
  });

  it('shows the required hint under the coordinates', async () => {
    await TestBed.configureTestingModule({
      imports: [
        MapMarkerConfigDialogComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {}, 'maps/en': {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({
          initialState: {
            instanceSettings: initialInstanceSettingsState,
            device: initialDeviceState,
          },
        }),
        {
          provide: MapsService,
          useValue: {
            getMarkersGeoJSON: () =>
              of({ type: 'FeatureCollection', features: [] }),
          },
        },
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    const fixture = TestBed.createComponent(MapMarkerConfigDialogComponent);
    fixture.componentRef.setInput('defaultMarkerType', MapMarkerType.PARKING);
    fixture.autoDetectChanges();
    await fixture.whenStable();
    const hint = () =>
      document.body.querySelector(
        '[data-cy="marker-form-coordinates-required"]',
      );

    fixture.componentInstance.open();
    await fixture.whenStable();
    expect(hint()).toBeNull();

    document.body
      .querySelector<HTMLButtonElement>('[data-cy="save-marker"]')
      .click();
    await fixture.whenStable();

    expect(hint()).not.toBeNull();
    expect(fixture.componentInstance.isOpen()).toBe(true);
  });
});
