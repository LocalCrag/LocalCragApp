import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockActions } from '@ngrx/effects/testing';
import { provideMockStore } from '@ngrx/store/testing';
import { NgxColorsTriggerDirective, Rgba } from 'ngx-colors';
import { EMPTY, firstValueFrom } from 'rxjs';
import { LineType } from '../../../enums/line-type';
import { FullScale } from '../../../models/scale';
import { initialInstanceSettingsState } from '../../../ngrx/reducers/instance-settings.reducers';
import { PageTitleService } from '../../../services/core/page-title.service';
import { ScalesService } from '../../../services/crud/scales.service';
import { ScaleFormComponent } from './scale-form.component';

describe('ScaleFormComponent', () => {
  let fixture: ComponentFixture<ScaleFormComponent>;
  let component: ScaleFormComponent;
  let http: HttpTestingController;
  let scalesService: ScalesService;

  // Each test uses its own scale name, because the scale cache is module-wide.
  function payload(name: string) {
    return {
      type: LineType.BOULDER,
      name,
      isDefault: false,
      grades: [
        { name: '1', value: 1 },
        { name: '2', value: 2 },
      ],
      gradeBrackets: {
        showDiagrams: true,
        stackedChartBrackets: [
          { value: 1, color: '#111111' },
          { value: 2, color: '#222222' },
        ],
        barChartBrackets: [
          { value: 1, name: 'one' },
          { value: 2, name: 'two' },
        ],
      },
    };
  }

  async function render(name: string, withTemplate = false) {
    if (!withTemplate) {
      // The save logic is under test, not the inputs of the template.
      TestBed.overrideComponent(ScaleFormComponent, {
        set: { template: '', imports: [] },
      });
    }
    await TestBed.configureTestingModule({
      imports: [
        ScaleFormComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideMockStore({
          initialState: { instanceSettings: initialInstanceSettingsState },
        }),
        provideMockActions(() => EMPTY),
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({
                lineType: LineType.BOULDER,
                name,
              }),
              queryParamMap: convertToParamMap({}),
            },
          },
        },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    scalesService = TestBed.inject(ScalesService);
    fixture = TestBed.createComponent(ScaleFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    http
      .expectOne((req) => req.method === 'GET' && req.url.includes(name))
      .flush(payload(name));
  }

  function cachedScale(name: string): Promise<FullScale> {
    return firstValueFrom(scalesService.getScale(LineType.BOULDER, name));
  }

  it('leaves the cached scale untouched when saving fails', async () => {
    await render('failing-scale');
    component.gradeControls().at(0).patchValue({ name: 'unsaved' });

    component.saveScale();
    const request = http.expectOne((req) => req.method === 'PUT');
    expect(request.request.body.grades[0].name).toBe('unsaved');
    request.flush({}, { status: 500, statusText: 'Server Error' });

    expect((await cachedScale('failing-scale')).grades[0].name).toBe('1');
    // The form keeps the edit, so the user can try again.
    expect(component.gradeControls().at(0).value.name).toBe('unsaved');
  });

  it('puts the saved scale into the cache', async () => {
    await render('saved-scale');
    component.gradeControls().at(0).patchValue({ name: 'saved' });

    component.saveScale();
    const request = http.expectOne((req) => req.method === 'PUT');
    request.flush({
      ...payload('saved-scale'),
      grades: request.request.body.grades,
    });

    expect((await cachedScale('saved-scale')).grades[0].name).toBe('saved');
    expect(component.scale.grades[0].name).toBe('saved');
  });

  it('stores a picked bracket color as #rrggbb in every picker format', async () => {
    await render('picker-scale', true);
    fixture.detectChanges();
    const picker = fixture.debugElement
      .query(By.directive(NgxColorsTriggerDirective))
      .injector.get(NgxColorsTriggerDirective);
    const pickerState = (
      picker as unknown as {
        stateService: {
          colorModel: string;
          set: (change: { value: Rgba; origin: string }) => void;
        };
      }
    ).stateService;
    const color = () =>
      component.stackedChartBracketsControls().at(0).value.color;

    // A click on the picker's format label can only reach hex.
    expect(picker.allowedModels).toEqual(['HEXA']);

    // The format the picker is in does not reach the form, and neither does alpha.
    for (const colorModel of ['RGBA', 'HSLA', 'HSVA', 'CMYK']) {
      pickerState.colorModel = colorModel;
      pickerState.set({ value: new Rgba(255, 0, 0, 0.5), origin: 'sliders' });
      expect(color()).toBe('#ff0000');
      pickerState.set({ value: new Rgba(59, 130, 246, 1), origin: 'text' });
      expect(color()).toBe('#3b82f6');
    }

    component.saveScale();
    const request = http.expectOne((req) => req.method === 'PUT');
    expect(request.request.body.gradeBrackets.stackedChartBrackets).toEqual([
      { value: 1, color: '#3b82f6' },
      { value: 2, color: '#222222' },
    ]);
  });
});
