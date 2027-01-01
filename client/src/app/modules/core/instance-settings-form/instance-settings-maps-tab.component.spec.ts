import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { TranslocoService } from '@jsverse/transloco';
import { createMapsFormGroup } from './instance-settings-maps-form';
import { InstanceSettingsMapsTabComponent } from './instance-settings-maps-tab.component';

describe('InstanceSettingsMapsTabComponent', () => {
  let component: InstanceSettingsMapsTabComponent;
  let http: HttpTestingController;

  const URL_A = 'https://tiles.example/a.json';
  const URL_B = 'https://tiles.example/b.json';

  const tileJson = (attribute: string) => ({
    vector_layers: [{ id: 'rocks', fields: { [attribute]: 'String' } }],
  });

  /** Adds a vector overlay whose first layer reads the source layer "rocks". */
  function addVectorOverlay(url: string) {
    component.addMapLayer();
    const index = component.mapOverlaysControls().length - 1;
    component.mapOverlaysControls().at(index).patchValue({
      type: 'vector',
      sourceKind: 'tilejson',
      url,
    });
    component.onOverlayTypeChange(index, 'vector');
    component
      .vectorLayersControls(index)
      .at(0)
      .get('sourceLayer')
      .setValue('rocks');
  }

  function attributeNames(overlayIndex: number): string[] {
    return component
      .tileJsonAttributeOptions(overlayIndex, 0)
      .map((option) => option.value);
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: TranslocoService,
          useValue: { translate: (key: string) => key },
        },
      ],
    }).overrideComponent(InstanceSettingsMapsTabComponent, {
      set: { template: '', imports: [] },
    });
    component = TestBed.createComponent(
      InstanceSettingsMapsTabComponent,
    ).componentInstance;
    component.group = createMapsFormGroup(TestBed.inject(FormBuilder));
    http = TestBed.inject(HttpTestingController);

    addVectorOverlay(URL_A);
    addVectorOverlay(URL_B);
  });

  afterEach(() => http.verify());

  it('offers the loaded TileJSON attributes for the overlay they were loaded for', () => {
    component.loadTileJsonAttributes(0);
    expect(component.tileJsonMeta(0)?.loading).toBe(true);
    http.expectOne(URL_A).flush(tileJson('rockType'));

    expect(attributeNames(0)).toEqual(['rockType']);
    expect(attributeNames(1)).toEqual([]);
    expect(component.tileJsonMeta(0)?.loading).toBe(false);
  });

  it('does not offer the attributes of a removed overlay for the overlay that takes its index', () => {
    component.loadTileJsonAttributes(0);
    http.expectOne(URL_A).flush(tileJson('rockType'));

    component.removeMapLayer(0);

    expect(attributeNames(0)).toEqual([]);
  });

  it('keeps the attributes with their overlay when it is moved', () => {
    component.loadTileJsonAttributes(0);
    http.expectOne(URL_A).flush(tileJson('rockType'));

    component.moveMapLayer(0, 'down');

    expect(attributeNames(0)).toEqual([]);
    expect(attributeNames(1)).toEqual(['rockType']);
  });

  it('assigns a response to the overlay that requested it when it was moved meanwhile', () => {
    component.loadTileJsonAttributes(0);
    component.moveMapLayer(0, 'down');
    http.expectOne(URL_A).flush(tileJson('rockType'));

    expect(attributeNames(0)).toEqual([]);
    expect(attributeNames(1)).toEqual(['rockType']);
  });

  it('shows a load error only on the overlay that failed', () => {
    component.loadTileJsonAttributes(0);
    http.expectOne(URL_A).flush('', { status: 500, statusText: 'Error' });
    expect(component.tileJsonMeta(0)?.error).toBeTruthy();

    component.moveMapLayer(0, 'down');

    expect(component.tileJsonMeta(0)?.error).toBeFalsy();
    expect(component.tileJsonMeta(1)?.error).toBeTruthy();
  });

  it('seeds categorical stops from the attributes of the moved overlay', () => {
    component.loadTileJsonAttributes(0);
    http.expectOne(URL_A).flush({
      vector_layers: [{ id: 'rocks', fields: { rockType: 'String' } }],
      tilestats: {
        layers: [
          {
            layer: 'rocks',
            attributes: [
              { attribute: 'rockType', values: ['granite', 'gneiss'] },
            ],
          },
        ],
      },
    });
    component.moveMapLayer(0, 'down');
    for (const index of [0, 1]) {
      component
        .vectorLayersControls(index)
        .at(0)
        .get('categoricalProperty')
        .setValue('rockType');
      component.seedCategoricalStopsFromTileJson(index, 0);
    }

    expect(component.categoricalStopsControls(0, 0).length).toBe(0);
    expect(
      component
        .categoricalStopsControls(1, 0)
        .getRawValue()
        .map((stop) => stop.value),
    ).toEqual(['granite', 'gneiss']);
  });
});
