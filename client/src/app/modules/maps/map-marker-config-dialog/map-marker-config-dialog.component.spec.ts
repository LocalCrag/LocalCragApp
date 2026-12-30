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
