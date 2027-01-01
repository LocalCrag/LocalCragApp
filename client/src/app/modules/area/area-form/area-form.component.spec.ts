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
import { Area } from '../../../models/area';
import { Sector } from '../../../models/sector';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { initialInstanceSettingsState } from '../../../ngrx/reducers/instance-settings.reducers';
import { AreasService } from '../../../services/crud/areas.service';
import { ClosureStateService } from '../../../services/crud/closure-state.service';
import { SectorsService } from '../../../services/crud/sectors.service';
import { PageTitleService } from '../../../services/core/page-title.service';
import { UploadService } from '../../../services/crud/upload.service';
import { AreaFormComponent } from './area-form.component';

vi.mock('maplibre-gl', async () => {
  const mock =
    await import('../../shared/forms/controls/coordinates/gps-picker-maplibre.mock');
  return {
    Map: mock.FakeMap,
    Marker: mock.FakeMarker,
    Popup: mock.FakePopup,
  };
});

describe('AreaFormComponent', () => {
  let fixture: ComponentFixture<AreaFormComponent>;
  let component: AreaFormComponent;
  let service: { getArea: Mock; createArea: Mock; updateArea: Mock };
  let navigate: Mock;
  let dispatch: Mock;

  async function render(slug?: string) {
    const existing = Object.assign(new Area(), {
      id: 'area-id',
      slug: 'the-area',
      name: 'The area',
      mapMarkers: [],
      closureSchedules: [],
    });
    service = {
      getArea: vi.fn(() => of(existing)),
      createArea: vi.fn((item: Area) => of(item)),
      updateArea: vi.fn((item: Area) => of(item)),
    };
    // The save logic is under test, not the editors, maps and uploads of the template.
    TestBed.overrideComponent(AreaFormComponent, {
      set: { template: '', imports: [] },
    });
    await TestBed.configureTestingModule({
      imports: [
        AreaFormComponent,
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
                'sector-slug': 'sector',
                ...(slug ? { 'area-slug': slug } : {}),
              }),
            },
          },
        },
        { provide: AreasService, useValue: service },
        {
          provide: SectorsService,
          useValue: {
            getSector: () => of(Object.assign(new Sector(), { secret: false })),
          },
        },
        {
          provide: ClosureStateService,
          useValue: { getSectorClosureState: () => of(null) },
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
    fixture = TestBed.createComponent(AreaFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('leaves the loading state when the update fails, so the form can be saved again', async () => {
    await render('the-area');
    service.updateArea.mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 400 })),
    );
    component.saveArea();
    expect(service.updateArea).toHaveBeenCalledTimes(1);
    expect(component.loadingState()).toBe(component.loadingStates.DEFAULT);
    expect(navigate).not.toHaveBeenCalled();

    component.saveArea();
    expect(service.updateArea).toHaveBeenCalledTimes(2);
    expect(dispatch).toHaveBeenCalledWith(toastNotification('AREA_UPDATED'));
    expect(navigate).toHaveBeenCalledWith([
      '/topo',
      'crag',
      'sector',
      'the-area',
    ]);
  });

  it('leaves the loading state when creating fails, so the form can be saved again', async () => {
    await render();
    component.areaForm.patchValue({ name: 'New area' });
    service.createArea.mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 400 })),
    );
    component.saveArea();
    expect(service.createArea).toHaveBeenCalledTimes(1);
    expect(component.loadingState()).toBe(component.loadingStates.DEFAULT);
    expect(navigate).not.toHaveBeenCalled();

    component.saveArea();
    expect(service.createArea).toHaveBeenCalledTimes(2);
    expect(dispatch).toHaveBeenCalledWith(toastNotification('AREA_CREATED'));
    expect(navigate).toHaveBeenCalledWith(['/topo', 'crag', 'sector', 'areas']);
  });

  it('stops setting the browser title of a new area after the form is closed', async () => {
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
