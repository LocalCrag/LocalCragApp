import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { of } from 'rxjs';
import { MapMarkerType } from '../../../enums/map-marker-type';
import { MapMarker } from '../../../models/map-marker';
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
});
