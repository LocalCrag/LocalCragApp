import { DIALOG_DATA } from '@angular/cdk/dialog';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { BrnDialogRef } from '@spartan-ng/brain/dialog';
import { of } from 'rxjs';
import type { Mock } from 'vitest';
import { initialInstanceSettingsState } from '../../../ngrx/reducers/instance-settings.reducers';
import { ScalesService } from '../../../services/crud/scales.service';
import { defaultLineListAdvancedFilters } from '../line-list-filters/line-list-filter.logic';
import {
  LineAdvancedFiltersDialogComponent,
  LineAdvancedFiltersDialogData,
} from './line-advanced-filters-dialog.component';

const CLIMB_SECTION = 'Climbed by me';

describe('LineAdvancedFiltersDialogComponent', () => {
  let fixture: ComponentFixture<LineAdvancedFiltersDialogComponent>;
  let close: Mock;

  async function render(data: Partial<LineAdvancedFiltersDialogData>) {
    close = vi.fn();
    const context: LineAdvancedFiltersDialogData = {
      initial: defaultLineListAdvancedFilters(),
      offerClimbFilter: true,
      availableScales: [{ label: 'ALL', value: undefined }],
      scaleKey: { label: 'ALL', value: undefined },
      gradeFilterRange: [-2, -2],
      maxGradeValue: null,
      ...data,
    };
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    await TestBed.configureTestingModule({
      imports: [
        LineAdvancedFiltersDialogComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: {
            en: {
              'line.lineList.advancedFiltersClimbSection': CLIMB_SECTION,
            },
          },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({
          initialState: { instanceSettings: initialInstanceSettingsState },
        }),
        { provide: DIALOG_DATA, useValue: context },
        { provide: BrnDialogRef, useValue: { close } },
        {
          provide: ScalesService,
          useValue: { getScale: () => of({ grades: [] }) },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(LineAdvancedFiltersDialogComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the climb filter when it is offered', async () => {
    await render({ offerClimbFilter: true });

    expect(fixture.nativeElement.textContent).toContain(CLIMB_SECTION);
  });

  it('hides the climb filter from logged-out visitors', async () => {
    await render({ offerClimbFilter: false });

    expect(fixture.nativeElement.textContent).not.toContain(CLIMB_SECTION);
  });
});
