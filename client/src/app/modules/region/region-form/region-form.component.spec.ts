import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { File } from '../../../models/file';
import { Region } from '../../../models/region';
import { initialInstanceSettingsState } from '../../../ngrx/reducers/instance-settings.reducers';
import { PageTitleService } from '../../../services/core/page-title.service';
import { InstanceSettingsService } from '../../../services/crud/instance-settings.service';
import { RegionService } from '../../../services/crud/region.service';
import { UploadService } from '../../../services/crud/upload.service';
import { RegionFormComponent } from './region-form.component';

describe('RegionFormComponent', () => {
  let fixture: ComponentFixture<RegionFormComponent>;
  let component: RegionFormComponent;
  let updateRegion: Mock;

  const bgImage = Object.assign(new File(), { id: 'bg-image-id' });
  const regionImage = Object.assign(new File(), { id: 'region-image-id' });

  async function render(image: File | null) {
    const region = Object.assign(new Region(), { name: 'The region', image });
    updateRegion = vi.fn((item: Region) => of(item));
    // The form values are under test, not the editors and upload of the template.
    TestBed.overrideComponent(RegionFormComponent, {
      set: { template: '', imports: [] },
    });
    await TestBed.configureTestingModule({
      imports: [
        RegionFormComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideRouter([]),
        provideMockStore({
          initialState: { instanceSettings: initialInstanceSettingsState },
        }),
        {
          provide: RegionService,
          useValue: { getRegion: () => of(region), updateRegion },
        },
        {
          provide: InstanceSettingsService,
          useValue: { getInstanceSettings: () => of({ bgImage }) },
        },
        {
          provide: UploadService,
          useValue: { saveFileFocusIfChanged: () => of(null) },
        },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
      ],
    }).compileComponents();
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(RegionFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('does not store the instance background image as the region image', async () => {
    await render(null);
    expect(component.regionForm.get('image').value).toBeNull();

    component.saveRegion();

    expect(updateRegion).toHaveBeenCalledTimes(1);
    expect(updateRegion.mock.calls[0][0].image).toBeNull();
  });

  it('keeps the region image when the region has one', async () => {
    await render(regionImage);
    expect(component.regionForm.get('image').value).toBe(regionImage);

    component.saveRegion();

    expect(updateRegion.mock.calls[0][0].image).toBe(regionImage);
  });

  it('leaves the loading state when saving fails', async () => {
    await render(null);
    updateRegion.mockReturnValue(throwError(() => new Error('500')));

    component.saveRegion();

    expect(component.loadingState()).toBe(component.loadingStates.DEFAULT);
  });
});
