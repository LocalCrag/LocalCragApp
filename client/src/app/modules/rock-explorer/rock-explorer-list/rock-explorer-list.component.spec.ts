import { SimpleChange } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { FeatureCollection, Geometry } from 'geojson';
import { RockExplorerUiService } from '../rock-explorer-ui.service';
import { RockExplorerListComponent } from './rock-explorer-list.component';

function collection(count: number): FeatureCollection<Geometry> {
  return {
    type: 'FeatureCollection',
    features: Array.from({ length: count }, (_, index) => ({
      type: 'Feature',
      id: `f${index}`,
      geometry: { type: 'Point', coordinates: [8, 50] },
      properties: { title: `Feature ${index}` },
    })),
  };
}

describe('RockExplorerListComponent', () => {
  let component: RockExplorerListComponent;

  function setFeatures(features: FeatureCollection<Geometry>): void {
    const previous = component.features;
    component.features = features;
    component.ngOnChanges({
      features: new SimpleChange(previous, features, previous === undefined),
    });
  }

  function visibleRows(): string[] {
    return component
      .viewRows()
      .slice(component.first(), component.first() + component.rows)
      .map((row) => row.id);
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideMockStore(),
        RockExplorerUiService,
        {
          provide: TranslocoService,
          useValue: { translate: (key: string) => key },
        },
      ],
    });
    component = TestBed.runInInjectionContext(
      () => new RockExplorerListComponent(),
    );
  });

  it('steps back to the last page with rows when the features shrink', () => {
    setFeatures(collection(60));
    component.onPage({ first: 50, rows: 25 });
    expect(visibleRows()).toHaveLength(10);

    // A toolbar filter leaves 30 features: page 3 no longer exists.
    setFeatures(collection(30));
    expect(component.first()).toBe(25);
    expect(visibleRows()).toHaveLength(5);

    setFeatures(collection(3));
    expect(component.first()).toBe(0);
    expect(visibleRows()).toHaveLength(3);

    setFeatures(collection(0));
    expect(component.first()).toBe(0);
  });

  it('keeps the current page when the features change but still reach it', () => {
    setFeatures(collection(60));
    component.onPage({ first: 25, rows: 25 });

    setFeatures(collection(40));

    expect(component.first()).toBe(25);
    expect(visibleRows()).toHaveLength(15);
  });
});
