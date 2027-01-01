import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { of } from 'rxjs';
import type { Mock } from 'vitest';
import { Crag } from '../../../models/crag';
import { ObjectType } from '../../../models/object';
import { RockExplorerFeature } from '../../../models/rock-explorer-feature';
import { Tag } from '../../../models/tag';
import { RockExplorerService } from '../../../services/crud/rock-explorer.service';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { RockExplorerMiscComponent } from './rock-explorer-misc.component';

vi.mock('maplibre-gl', async () => {
  const mock =
    await import('../../shared/forms/controls/coordinates/gps-picker-maplibre.mock');
  return {
    Map: mock.FakeMap,
    Marker: mock.FakeMarker,
    Popup: mock.FakePopup,
  };
});

describe('RockExplorerMiscComponent', () => {
  let component: RockExplorerMiscComponent;
  let updateFeature: Mock;
  let sentBodies: any[];

  beforeEach(async () => {
    sentBodies = [];
    // Serializes like the real service, so payloads that cannot be sent throw.
    updateFeature = vi.fn((feature: RockExplorerFeature) => {
      sentBodies.push(RockExplorerFeature.serialize(feature));
      return of(feature);
    });
    await TestBed.configureTestingModule({
      imports: [
        RockExplorerMiscComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        { provide: RockExplorerService, useValue: { updateFeature } },
        { provide: ConfirmDialogService, useValue: {} },
      ],
    }).compileComponents();
    component = TestBed.createComponent(
      RockExplorerMiscComponent,
    ).componentInstance;
  });

  it('saves parking sites of a feature that has topo links', () => {
    const topoLink = new Tag();
    topoLink.object = Object.assign(new Crag(), { id: 'crag-1' });
    topoLink.objectType = ObjectType.Crag;
    component.object = Object.assign(new RockExplorerFeature(), {
      id: 'feature-1',
      status: 'published',
      topoLinks: [topoLink],
    });
    component.parkingSites.set([
      { id: 'parking-1', lat: 50.1, lng: 7.2, title: null, description: null },
    ]);

    component.saveAll();

    expect(updateFeature).toHaveBeenCalledTimes(1);
    expect(updateFeature.mock.calls[0][0].id).toBe('feature-1');
    expect(sentBodies[0].topoLinks).toEqual([
      { objectType: ObjectType.Crag, objectId: 'crag-1' },
    ]);
    expect(sentBodies[0].parkingSites).toEqual([
      expect.objectContaining({ id: 'parking-1', lat: 50.1, lng: 7.2 }),
    ]);
    expect(component.saving()).toBe(false);
  });
});
