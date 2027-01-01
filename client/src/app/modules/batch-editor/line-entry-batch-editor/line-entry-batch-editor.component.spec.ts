import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { LineType } from '../../../enums/line-type';
import { LoadingState } from '../../../enums/loading-state';
import { LanguageService } from '../../../services/core/language.service';
import { PageTitleService } from '../../../services/core/page-title.service';
import { BatchEditorService } from '../../../services/crud/batch-editor.service';
import { ScalesService } from '../../../services/crud/scales.service';
import { LineEntryBatchEditorComponent } from './line-entry-batch-editor.component';

describe('LineEntryBatchEditorComponent', () => {
  let component: LineEntryBatchEditorComponent;
  let batchCreateLines: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    // The date picker yields local midnight. East of UTC that instant is still the previous day in UTC.
    vi.stubEnv('TZ', 'Europe/Berlin');
    batchCreateLines = vi.fn().mockReturnValue(of({ topoImages: [] }));
    TestBed.configureTestingModule({
      providers: [
        provideMockStore(),
        { provide: ActivatedRoute, useValue: {} },
        { provide: Router, useValue: {} },
        { provide: TranslocoService, useValue: {} },
        { provide: ScalesService, useValue: {} },
        { provide: LanguageService, useValue: {} },
        { provide: PageTitleService, useValue: {} },
        { provide: BatchEditorService, useValue: { batchCreateLines } },
      ],
    }).overrideComponent(LineEntryBatchEditorComponent, {
      set: { template: '', imports: [] },
    });
    component = TestBed.createComponent(
      LineEntryBatchEditorComponent,
    ).componentInstance;
  });

  afterEach(() => vi.unstubAllEnvs());

  function fillForm(pickedDate: Date) {
    const fb = TestBed.inject(FormBuilder);
    component.topoImageBatchUploadForm = fb.group({
      images: [[{ id: 'image-1' }]],
      lines: fb.group({
        lines: fb.array([fb.control({ name: 'Line 1' })]),
        type: [LineType.BOULDER],
        scale: ['FB'],
        faDate: [pickedDate],
      }),
      selectedTopoImage: [null],
    });
  }

  it('sends the picked calendar day as set date in gym mode', () => {
    (component as unknown as { gymMode: boolean }).gymMode = true;
    fillForm(new Date(2026, 4, 10));

    component.saveLinesAndTopoImages();

    const payload = batchCreateLines.mock.calls[0][0];
    expect(payload.setDate).toBe('2026-05-10');
    expect(payload.faDate).toBeNull();
  });

  it('sends the picked calendar day as first ascent date outside gym mode', () => {
    fillForm(new Date(2026, 4, 10));

    component.saveLinesAndTopoImages();

    const payload = batchCreateLines.mock.calls[0][0];
    expect(payload.faDate).toBe('2026-05-10');
    expect(payload.setDate).toBeNull();
  });

  it('lets the user save again after saving failed', () => {
    batchCreateLines.mockReturnValue(throwError(() => new Error('500')));
    fillForm(new Date(2026, 4, 10));

    component.saveLinesAndTopoImages();

    expect(component.loadingState()).toBe(LoadingState.DEFAULT);
  });
});
