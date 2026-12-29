import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Feature, Geometry } from 'geojson';
import { MapMarkerProperties } from '../../../models/map-marker';
import { MapItemInfoDialogComponent } from './map-item-info-dialog.component';

describe('MapItemInfoDialogComponent', () => {
  let component: MapItemInfoDialogComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [MapItemInfoDialogComponent],
      providers: [{ provide: Router, useValue: {} }],
    })
      .overrideComponent(MapItemInfoDialogComponent, {
        set: { template: '', imports: [] },
      })
      .compileComponents();

    component = TestBed.createComponent(
      MapItemInfoDialogComponent,
    ).componentInstance;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('opens Google Maps without giving it a handle on this window', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    component.feature.set({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [7.1, 50.2] },
      properties: {} as MapMarkerProperties,
    } as Feature<Geometry, MapMarkerProperties>);

    component.navigateToItem();

    expect(open).toHaveBeenCalledWith(
      'https://maps.google.com/?q=50.2,7.1',
      '_blank',
      'noopener,noreferrer',
    );
  });
});
