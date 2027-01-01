import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { of } from 'rxjs';
import { Area } from '../../../models/area';
import { initialInstanceSettingsState } from '../../../ngrx/reducers/instance-settings.reducers';
import { LanguageService } from '../../../services/core/language.service';
import { AreasService } from '../../../services/crud/areas.service';
import { ClosureStateService } from '../../../services/crud/closure-state.service';
import { ScalesService } from '../../../services/crud/scales.service';
import { LineEntryBatchLineFormComponent } from './line-entry-batch-line-form.component';

describe('LineEntryBatchLineFormComponent', () => {
  let fixture: ComponentFixture<LineEntryBatchLineFormComponent>;
  let component: LineEntryBatchLineFormComponent;
  let control: FormControl;

  function state(instanceName: string) {
    return {
      instanceSettings: { ...initialInstanceSettingsState, instanceName },
    };
  }

  beforeEach(async () => {
    control = new FormControl(null);
    await TestBed.configureTestingModule({
      imports: [
        LineEntryBatchLineFormComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({ initialState: state('Crag') }),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap({ 'area-slug': 'area' }) },
          },
        },
        {
          provide: AreasService,
          useValue: { getArea: () => of(new Area()) },
        },
        {
          provide: ClosureStateService,
          useValue: { getAreaClosureState: () => of({ closed: false }) },
        },
        { provide: ScalesService, useValue: { getScales: () => of([]) } },
        { provide: LanguageService, useValue: { renderedLanguage$: of(true) } },
      ],
    })
      // Only the subscriptions of the row are under test.
      .overrideTemplate(LineEntryBatchLineFormComponent, '')
      .compileComponents();
    fixture = TestBed.createComponent(LineEntryBatchLineFormComponent);
    component = fixture.componentInstance;
    component.control = control;
    fixture.detectChanges();
  });

  it('marks its fields as touched with the control of the row', () => {
    control.markAsTouched();

    expect(component.lineForm.get('name')!.touched).toBe(true);
  });

  it('stops following the control and the instance settings when the row is removed', () => {
    const lineForm = component.lineForm;

    fixture.destroy();
    control.markAsTouched();
    TestBed.inject(MockStore).setState(state('Renamed'));

    expect(component.lineForm).toBe(lineForm);
    expect(lineForm.get('name')!.touched).toBe(false);
  });
});
