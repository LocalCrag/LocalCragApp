import { Title } from '@angular/platform-browser';
import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { Crag } from '../../../models/crag';
import { Sector } from '../../../models/sector';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { initialInstanceSettingsState } from '../../../ngrx/reducers/instance-settings.reducers';
import { ClosureStateService } from '../../../services/crud/closure-state.service';
import { CragsService } from '../../../services/crud/crags.service';
import { SectorsService } from '../../../services/crud/sectors.service';
import { PageTitleService } from '../../../services/core/page-title.service';
import { UploadService } from '../../../services/crud/upload.service';
import { SectorFormComponent } from './sector-form.component';

vi.mock('maplibre-gl', async () => {
  const mock =
    await import('../../shared/forms/controls/coordinates/gps-picker-maplibre.mock');
  return {
    Map: mock.FakeMap,
    Marker: mock.FakeMarker,
    Popup: mock.FakePopup,
  };
});

describe('SectorFormComponent', () => {
  let fixture: ComponentFixture<SectorFormComponent>;
  let component: SectorFormComponent;
  let service: { getSector: Mock; createSector: Mock; updateSector: Mock };
  let navigate: Mock;
  let dispatch: Mock;

  async function render(slug?: string) {
    const existing = Object.assign(new Sector(), {
      id: 'sector-id',
      slug: 'the-sector',
      name: 'The sector',
      mapMarkers: [],
      closureSchedules: [],
    });
    service = {
      getSector: vi.fn(() => of(existing)),
      createSector: vi.fn((item: Sector) => of(item)),
      updateSector: vi.fn((item: Sector) => of(item)),
    };
    // The save logic is under test, not the editors, maps and uploads of the template.
    TestBed.overrideComponent(SectorFormComponent, {
      set: { template: '', imports: [] },
    });
    await TestBed.configureTestingModule({
      imports: [
        SectorFormComponent,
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
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({
                'crag-slug': 'crag',
                ...(slug ? { 'sector-slug': slug } : {}),
              }),
            },
          },
        },
        { provide: SectorsService, useValue: service },
        {
          provide: CragsService,
          useValue: {
            getCrag: () => of(Object.assign(new Crag(), { secret: false })),
          },
        },
        {
          provide: ClosureStateService,
          useValue: { getCragClosureState: () => of(null) },
        },
        {
          provide: UploadService,
          useValue: { saveFileFocusIfChanged: () => of(null) },
        },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
      ],
    }).compileComponents();
    navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true) as Mock;
    dispatch = vi.spyOn(TestBed.inject(MockStore), 'dispatch') as Mock;
    fixture = TestBed.createComponent(SectorFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('leaves the loading state when the update fails, so the form can be saved again', async () => {
    await render('the-sector');
    service.updateSector.mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 400 })),
    );
    component.saveCrag();
    expect(service.updateSector).toHaveBeenCalledTimes(1);
    expect(component.loadingState()).toBe(component.loadingStates.DEFAULT);
    expect(navigate).not.toHaveBeenCalled();

    component.saveCrag();
    expect(service.updateSector).toHaveBeenCalledTimes(2);
    expect(dispatch).toHaveBeenCalledWith(toastNotification('SECTOR_UPDATED'));
    expect(navigate).toHaveBeenCalledWith(['/topo', 'crag', 'the-sector']);
  });

  it('leaves the loading state when creating fails, so the form can be saved again', async () => {
    await render();
    component.sectorForm.patchValue({ name: 'New sector' });
    service.createSector.mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 400 })),
    );
    component.saveCrag();
    expect(service.createSector).toHaveBeenCalledTimes(1);
    expect(component.loadingState()).toBe(component.loadingStates.DEFAULT);
    expect(navigate).not.toHaveBeenCalled();

    component.saveCrag();
    expect(service.createSector).toHaveBeenCalledTimes(2);
    expect(dispatch).toHaveBeenCalledWith(toastNotification('SECTOR_CREATED'));
    expect(navigate).toHaveBeenCalledWith(['/topo', 'crag', 'sectors']);
  });

  it('stops setting the browser title of a new sector after the form is closed', async () => {
    await render();
    const setTitle = vi.spyOn(TestBed.inject(Title), 'setTitle');
    fixture.destroy();

    TestBed.inject(MockStore).setState({
      instanceSettings: {
        ...initialInstanceSettingsState,
        instanceName: 'Renamed',
      },
    });

    expect(setTitle).not.toHaveBeenCalled();
  });
});
