import { DIALOG_DATA } from '@angular/cdk/dialog';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { BrnDialogRef } from '@spartan-ng/brain/dialog';
import { of } from 'rxjs';
import type { Mock } from 'vitest';
import { GeocodingService } from '../../../../services/core/geocoding.service';
import { CondicasterService } from '../../../../services/crud/condicaster.service';
import { CondicasterCragSearchComponent } from './condicaster-crag-search.component';

describe('CondicasterCragSearchComponent', () => {
  let fixture: ComponentFixture<CondicasterCragSearchComponent>;
  let component: CondicasterCragSearchComponent;
  let search: Mock;

  beforeEach(async () => {
    vi.useFakeTimers();
    search = vi.fn(() => of([]));
    // The search logic is under test, not the template.
    TestBed.overrideComponent(CondicasterCragSearchComponent, {
      set: { template: '', imports: [] },
    });
    await TestBed.configureTestingModule({
      imports: [
        CondicasterCragSearchComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        { provide: DIALOG_DATA, useValue: { coordinates: null } },
        { provide: BrnDialogRef, useValue: { close: vi.fn() } },
        { provide: GeocodingService, useValue: { search } },
        { provide: CondicasterService, useValue: { searchCrags: vi.fn() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(CondicasterCragSearchComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('stops the spinner after returning to the searched query within the debounce', () => {
    component['onQueryChange']('Fontainebleau');
    vi.advanceTimersByTime(350);
    expect(search).toHaveBeenCalledTimes(1);
    expect(component['searchingPlaces']()).toBe(false);
    expect(component['errorKey']()).toBe('condicaster.search.noPlaces');

    // Type one more character and delete it again before the debounce ends.
    component['onQueryChange']('Fontainebleaux');
    vi.advanceTimersByTime(100);
    component['onQueryChange']('Fontainebleau');
    expect(component['searchingPlaces']()).toBe(true);
    vi.advanceTimersByTime(350);

    expect(search).toHaveBeenCalledTimes(2);
    expect(component['searchingPlaces']()).toBe(false);
    expect(component['errorKey']()).toBe('condicaster.search.noPlaces');
  });
});
