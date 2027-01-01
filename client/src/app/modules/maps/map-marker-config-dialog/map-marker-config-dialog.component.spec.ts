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

  function fill(type: MapMarkerType, name: string | null = null) {
    component.mapMarkerForm.patchValue({
      type,
      name,
      coordinates: { lat: 50, lng: 8 },
    });
  }

  it('emits a new marker once', () => {
    component.open();
    fill(MapMarkerType.PARKING, 'Lot');
    component.save();

    expect(emitted.length).toBe(1);
    expect(emitted[0].type).toBe(MapMarkerType.PARKING);
    expect(emitted[0].name).toBe('Lot');
    expect(component.isOpen()).toBe(false);
  });

  it('does not emit a marker again when it is edited before the form is saved', () => {
    component.open();
    fill(MapMarkerType.PARKING, 'Lot');
    component.save();
    const added = emitted[0];
    expect(added.id).toBeFalsy();

    // The parent list opens the unsaved marker for editing.
    component.open(added);
    fill(MapMarkerType.PARKING, 'Lower lot');
    component.save();

    expect(emitted).toEqual([added]);
    expect(added.name).toBe('Lower lot');
  });

  it('does not emit a stored marker that is edited', () => {
    const stored = Object.assign(new MapMarker(), {
      id: 'marker-1',
      type: MapMarkerType.PARKING,
      coordinates: { lat: 50, lng: 8 },
    });
    component.open(stored);
    fill(MapMarkerType.PARKING, 'Lot');
    component.save();

    expect(emitted).toEqual([]);
    expect(stored.name).toBe('Lot');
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

describe('MapMarkerConfigDialogComponent restricted types', () => {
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
    fixture.componentRef.setInput('defaultMarkerType', MapMarkerType.CRAG);
    fixture.componentRef.setInput('disabledMarkerTypes', [
      MapMarkerType.TOPO_IMAGE,
      MapMarkerType.AREA,
      MapMarkerType.SECTOR,
    ]);
    fixture.detectChanges();
    emitted = [];
    component.newMarker.subscribe((marker) => emitted.push(marker));
  });

  function marker(type: MapMarkerType, id: string | null = null): MapMarker {
    return Object.assign(new MapMarker(), {
      id,
      type,
      coordinates: { lat: 50, lng: 8 },
    });
  }

  function setExisting(markers: MapMarker[]) {
    fixture.componentRef.setInput('existingMarkers', markers);
    fixture.detectChanges();
  }

  it('offers the crag type with its default for the first marker', () => {
    component.open();

    expect(component.types()).toContain(MapMarkerType.CRAG);
    expect(component.mapMarkerForm.get('type').value).toBe(MapMarkerType.CRAG);
  });

  it('does not offer a second crag marker', () => {
    setExisting([marker(MapMarkerType.CRAG, 'crag-marker')]);
    component.open();

    expect(component.types()).toEqual([
      MapMarkerType.PARKING,
      MapMarkerType.ACCESS_POINT,
      MapMarkerType.OTHER,
    ]);
    // The default type is taken, so the user has to pick one.
    expect(component.mapMarkerForm.get('type').value).toBeNull();
    component.mapMarkerForm.patchValue({ coordinates: { lat: 50, lng: 8 } });
    component.save();
    expect(emitted).toEqual([]);
  });

  it('does not offer a second crag marker when the first one is not saved yet', () => {
    setExisting([marker(MapMarkerType.CRAG)]);
    component.open();

    expect(component.types()).not.toContain(MapMarkerType.CRAG);
  });

  it('keeps the crag type when the crag marker itself is edited', () => {
    const cragMarker = marker(MapMarkerType.CRAG, 'crag-marker');
    setExisting([cragMarker, marker(MapMarkerType.PARKING, 'parking')]);
    component.open(cragMarker);

    expect(component.types()).toContain(MapMarkerType.CRAG);
    expect(component.mapMarkerForm.get('type').value).toBe(MapMarkerType.CRAG);
  });

  it('does not let another marker be changed to the crag type', () => {
    const parking = marker(MapMarkerType.PARKING, 'parking');
    setExisting([marker(MapMarkerType.CRAG, 'crag-marker'), parking]);
    component.open(parking);

    expect(component.types()).not.toContain(MapMarkerType.CRAG);
  });
});
