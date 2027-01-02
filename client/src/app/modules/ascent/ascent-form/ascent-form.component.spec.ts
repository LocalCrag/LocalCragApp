import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationInitStatus } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DIALOG_DATA } from '@angular/cdk/dialog';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { BrnDialogRef } from '@spartan-ng/brain/dialog';
import { config, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { LoadingState } from '../../../enums/loading-state';
import { Ascent } from '../../../models/ascent';
import { Line } from '../../../models/line';
import { Video } from '../../../models/video';
import { reloadAfterAscent } from '../../../ngrx/actions/ascent.actions';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { AscentsService } from '../../../services/crud/ascents.service';
import { ScalesService } from '../../../services/crud/scales.service';
import { AscentFormComponent } from './ascent-form.component';

const GRADES = [
  { name: 'Project', value: -1 },
  { name: '6a', value: 10 },
  { name: '6b', value: 12 },
  { name: '7a', value: 16 },
];

function line(): Line {
  const l = new Line();
  l.id = 'line-1';
  l.type = 'BOULDER' as Line['type'];
  l.gradeScale = 'FB';
  l.authorGradeValue = 12;
  l.userGradeValue = 16;
  return l;
}

function existingAscent(overrides: Partial<Ascent> = {}): Ascent {
  const ascent = new Ascent();
  ascent.id = 'ascent-1';
  ascent.line = line();
  ascent.gradeValue = 10;
  ascent.rating = 4;
  ascent.soft = true;
  ascent.hard = false;
  ascent.fa = false;
  ascent.flash = true;
  ascent.withKneepad = false;
  ascent.comment = 'Nice';
  ascent.year = null;
  ascent.date = new Date(2026, 5, 1);
  ascent.video = null;
  return Object.assign(ascent, overrides);
}

describe('AscentFormComponent', () => {
  let fixture: ComponentFixture<AscentFormComponent>;
  let component: AscentFormComponent;
  let ascentsService: { createAscent: Mock; updateAscent: Mock };
  let dialogRef: { close: Mock };
  let dispatch: Mock;

  beforeEach(() => {
    // Spartan tooltips measure their host; jsdom has no ResizeObserver.
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function render(
    context: { line?: Line; ascent?: Ascent },
    settings: { displayUserGrades?: boolean; gymMode?: boolean } = {},
    scales: { getScale?: Mock; gradeNameByValue?: Mock } = {},
  ) {
    ascentsService = {
      createAscent: vi.fn(() => of(null)),
      updateAscent: vi.fn(() => of(null)),
    };
    dialogRef = { close: vi.fn() };
    await TestBed.configureTestingModule({
      imports: [
        AscentFormComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({
          initialState: {
            instanceSettings: {
              displayUserGrades: settings.displayUserGrades ?? false,
              gymMode: settings.gymMode ?? false,
            },
          },
        }),
        { provide: DIALOG_DATA, useValue: context },
        { provide: BrnDialogRef, useValue: dialogRef },
        { provide: AscentsService, useValue: ascentsService },
        {
          provide: ScalesService,
          useValue: {
            getScale: vi.fn(() => of({ grades: GRADES })),
            gradeNameByValue: vi.fn(
              (_type: string, _scale: string, value: number) =>
                of(GRADES.find((g) => g.value === value)?.name ?? '?'),
            ),
            gradeNameByValueMap: vi.fn(() => of({})),
            ...scales,
          },
        },
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    dispatch = vi.spyOn(TestBed.inject(MockStore), 'dispatch') as Mock;
    fixture = TestBed.createComponent(AscentFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function form() {
    return component.ascentForm;
  }

  function submit(): void {
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[data-cy="submit"]')!
      .click();
  }

  function faToggle(): HTMLButtonElement | undefined {
    return [
      ...(
        fixture.nativeElement as HTMLElement
      ).querySelectorAll<HTMLButtonElement>('button.ascent-flag'),
    ].find((button) => button.textContent!.includes('ascentForm.fa'));
  }

  function createdAscent(): Ascent {
    return ascentsService.createAscent.mock.lastCall![0];
  }

  describe('create', () => {
    it('loads the scale without negative (project) grades', async () => {
      await render({ line: line() });
      expect(component.grades().map((g) => g.name)).toEqual(['6a', '6b', '7a']);
    });

    it('defaults the grade to the author grade and enables the form', async () => {
      await render({ line: line() });
      expect(form().enabled).toBe(true);
      expect(form().get('grade')!.value).toEqual({ name: '6b', value: 12 });
      expect(component.editMode).toBe(false);
    });

    it('defaults to the user grade when the instance displays user grades', async () => {
      await render({ line: line() }, { displayUserGrades: true });
      expect(form().get('grade')!.value).toEqual({ name: '7a', value: 16 });
    });

    it('requires a rating before saving', async () => {
      await render({ line: line() });
      submit();
      expect(ascentsService.createAscent).not.toHaveBeenCalled();
      expect(form().get('rating')!.touched).toBe(true);
      expect(form().get('rating')!.hasError('required')).toBe(true);
    });

    it('rejects dates in the future', async () => {
      await render({ line: line() });
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      form().patchValue({ rating: 3, date: tomorrow });
      expect(form().get('date')!.hasError('dateInFuture')).toBe(true);
      submit();
      expect(ascentsService.createAscent).not.toHaveBeenCalled();
    });

    it('limits the comment to the server length', async () => {
      await render({ line: line() });
      form().patchValue({ comment: 'x'.repeat(5001) });
      expect(form().get('comment')!.hasError('maxlength')).toBe(true);
    });

    it('creates an ascent with a full date and reloads the line', async () => {
      await render({ line: line() });
      const date = new Date(2026, 2, 14);
      form().patchValue({
        rating: 5,
        date,
        flash: true,
        withKneepad: true,
        comment: 'Great',
      });
      submit();

      const ascent = createdAscent();
      expect(ascent.gradeValue).toBe(12);
      expect(ascent.rating).toBe(5);
      expect(ascent.date).toBe(date);
      expect(ascent.year).toBeNull();
      expect(ascent.flash).toBe(true);
      expect(ascent.withKneepad).toBe(true);
      expect(ascent.comment).toBe('Great');
      expect(ascent.video).toBeNull();
      expect(ascent.line.id).toBe('line-1');
      expect(ascent.id).toBeUndefined();
      expect(dispatch).toHaveBeenCalledWith(toastNotification('ASCENT_ADDED'));
      expect(dispatch).toHaveBeenCalledWith(
        reloadAfterAscent({ ascendedLineId: 'line-1' }),
      );
      expect(dialogRef.close).toHaveBeenCalled();
    });

    it('sends only the year when "year only" is selected', async () => {
      await render({ line: line() });
      form().patchValue({
        rating: 2,
        yearOnly: true,
        year: new Date(2019, 6, 1),
      });
      submit();
      expect(createdAscent().year).toBe(2019);
      expect(createdAscent().date).toBeNull();
    });

    it('keeps soft and hard mutually exclusive', async () => {
      await render({ line: line() });
      form().get('soft')!.setValue(true);
      form().get('hard')!.setValue(true);
      expect(form().get('soft')!.value).toBe(false);
      form().get('soft')!.setValue(true);
      expect(form().get('hard')!.value).toBe(false);
    });

    it('warns when the chosen grade is three or more steps off the line grade', async () => {
      await render({ line: line() });
      form().get('grade')!.setValue({ name: '6a', value: 10 });
      expect(component.gradeDifferenceWarning()).toBe(false);
      form().get('grade')!.setValue({ name: '7a', value: 16 });
      expect(component.gradeDifferenceWarning()).toBe(true);
    });

    it('sends a video only when the video form is open and has a url', async () => {
      await render({ line: line() });
      const video = new Video();
      video.url = '   ';
      form().patchValue({ rating: 3 });
      component.showVideoForm();
      form().patchValue({ video });
      component.saveAscent();
      expect(createdAscent().video).toBeNull();

      video.url = 'https://youtu.be/abc';
      form().patchValue({ video });
      component.saveAscent();
      expect(createdAscent().video).toBe(video);

      component.hideVideoForm();
      expect(form().get('video')!.value).toBeNull();
      component.saveAscent();
      expect(createdAscent().video).toBeNull();
    });

    it('hides the first-ascent toggle in gym mode', async () => {
      await render({ line: line() }, { gymMode: true });
      fixture.detectChanges();
      expect(faToggle()).toBeUndefined();
    });

    it('shows the first-ascent toggle outside gym mode', async () => {
      await render({ line: line() });
      fixture.detectChanges();
      expect(faToggle()).toBeDefined();
    });
  });

  describe('quick date presets', () => {
    beforeEach(async () => {
      await render({ line: line() });
      form().get('yearOnly')!.setValue(true);
    });

    it('today sets date and year and leaves "year only"', () => {
      component.setToToday();
      const date: Date = form().get('date')!.value;
      expect(date.toDateString()).toBe(new Date().toDateString());
      expect(form().get('year')!.value).toBe(date);
      expect(form().get('yearOnly')!.value).toBe(false);
    });

    it('last Saturday and last Sunday pick past weekend days', () => {
      component.setToLastSaturday();
      const saturday: Date = form().get('date')!.value;
      expect(saturday.getDay()).toBe(6);
      expect(saturday.getTime()).toBeLessThanOrEqual(Date.now());
      component.setToLastSunday();
      const sunday: Date = form().get('date')!.value;
      expect(sunday.getDay()).toBe(0);
      expect(sunday.getTime()).toBeLessThanOrEqual(Date.now());
      expect(form().get('yearOnly')!.value).toBe(false);
    });
  });

  describe('edit', () => {
    it('prefills the form from the ascent', async () => {
      await render({ ascent: existingAscent() });
      expect(component.editMode).toBe(true);
      expect(form().enabled).toBe(true);
      expect(form().getRawValue()).toMatchObject({
        grade: { name: '6a', value: 10 },
        rating: 4,
        soft: true,
        hard: false,
        flash: true,
        comment: 'Nice',
        yearOnly: false,
      });
      expect(form().get('date')!.value).toEqual(new Date(2026, 5, 1));
      expect(component.videoFormOpen).toBe(false);
    });

    it('prefills a year-only ascent and opens the video form for an existing video', async () => {
      const video = new Video();
      video.url = 'https://youtu.be/xyz';
      await render({
        ascent: existingAscent({ year: 2015, date: null, video }),
      });
      expect(form().get('yearOnly')!.value).toBe(true);
      expect((form().get('year')!.value as Date).getFullYear()).toBe(2015);
      expect(component.videoFormOpen).toBe(true);
    });

    it('saves a year-only ascent of the current year in January', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(2026, 0, 15, 12));
      try {
        await render({ ascent: existingAscent({ year: 2026, date: null }) });
        expect(form().get('date')!.errors).toBeNull();
        submit();
        const updated: Ascent = ascentsService.updateAscent.mock.lastCall![0];
        expect(updated.year).toBe(2026);
        expect(updated.date).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it('updates the existing ascent', async () => {
      await render({ ascent: existingAscent() });
      form().patchValue({ rating: 1 });
      submit();
      expect(ascentsService.createAscent).not.toHaveBeenCalled();
      const updated: Ascent = ascentsService.updateAscent.mock.lastCall![0];
      expect(updated.id).toBe('ascent-1');
      expect(updated.rating).toBe(1);
      expect(updated.soft).toBe(true);
      expect(dispatch).toHaveBeenCalledWith(
        toastNotification('ASCENT_UPDATED'),
      );
      expect(dialogRef.close).toHaveBeenCalled();
    });

    it('leaves the loading state when updating fails, so saving can be retried', async () => {
      await render({ ascent: existingAscent() });
      ascentsService.updateAscent.mockReturnValueOnce(
        throwError(() => new Error('rejected')),
      );

      component.saveAscent();

      expect(component.loadingState()).toBe(LoadingState.DEFAULT);
      expect(dialogRef.close).not.toHaveBeenCalled();

      component.saveAscent();

      expect(ascentsService.updateAscent).toHaveBeenCalledTimes(2);
      expect(dialogRef.close).toHaveBeenCalled();
    });
  });

  it('leaves the loading state when creating fails, so saving can be retried', async () => {
    await render({ line: line() });
    form().patchValue({ rating: 3 });
    ascentsService.createAscent.mockReturnValueOnce(
      throwError(() => new Error('rejected')),
    );

    component.saveAscent();

    expect(component.loadingState()).toBe(LoadingState.DEFAULT);
    expect(dialogRef.close).not.toHaveBeenCalled();

    component.saveAscent();

    expect(ascentsService.createAscent).toHaveBeenCalledTimes(2);
    expect(dialogRef.close).toHaveBeenCalled();
  });

  it('stops following the instance settings once the dialog is closed', async () => {
    await render({ line: line() });
    const scales = TestBed.inject(ScalesService) as unknown as {
      gradeNameByValue: Mock;
    };
    const store = TestBed.inject(MockStore);
    scales.gradeNameByValue.mockClear();

    fixture.destroy();
    store.setState({
      instanceSettings: { displayUserGrades: true, gymMode: false },
    });

    // Neither the default grade nor the grade warning is computed again.
    expect(scales.gradeNameByValue).not.toHaveBeenCalled();
    expect(form().get('grade')!.value).toEqual({ name: '6b', value: 12 });
  });

  describe('when the scale cannot be loaded', () => {
    let scaleAvailable: boolean;
    let scales: { getScale: Mock; gradeNameByValue: Mock };

    beforeEach(() => {
      // The failed requests are still reported; RxJS sends them here.
      config.onUnhandledError = vi.fn();
      scaleAvailable = false;
      const failure = throwError(() => new HttpErrorResponse({ status: 500 }));
      scales = {
        getScale: vi.fn(() =>
          scaleAvailable ? of({ grades: GRADES }) : failure,
        ),
        gradeNameByValue: vi.fn(() => (scaleAvailable ? of('6b') : failure)),
      };
    });

    afterEach(() => {
      config.onUnhandledError = null;
    });

    function shown() {
      const element = fixture.nativeElement as HTMLElement;
      return {
        form: !!element.querySelector('form'),
        submit: !!element.querySelector('[data-cy="submit"]'),
        error: !!element.querySelector('[data-cy="load-error"]'),
      };
    }

    /** The failed requests are still reported. */
    async function reported() {
      await vi.waitFor(() =>
        expect(config.onUnhandledError).toHaveBeenCalled(),
      );
      // Let the reports of the other failed requests arrive as well.
      await new Promise((resolve) => setTimeout(resolve));
    }

    async function retry() {
      scaleAvailable = true;
      (fixture.nativeElement as HTMLElement)
        .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
        .click();
      fixture.detectChanges();
      await fixture.whenStable();
    }

    it('offers to try again instead of a form that stays disabled', async () => {
      await render({ line: line() }, {}, scales);

      expect(shown()).toEqual({ form: false, submit: false, error: true });
      await reported();

      await retry();

      expect(shown()).toEqual({ form: true, submit: true, error: false });
      expect(form().enabled).toBe(true);
      expect(form().get('grade').value).toEqual({ name: '6b', value: 12 });
      expect(component.grades().map((grade) => grade.value)).toEqual([
        10, 12, 16,
      ]);
    });

    it('offers to try again when editing an ascent', async () => {
      await render({ ascent: existingAscent() }, {}, scales);

      expect(shown()).toEqual({ form: false, submit: false, error: true });
      await reported();

      await retry();

      expect(shown()).toEqual({ form: true, submit: true, error: false });
      expect(form().enabled).toBe(true);
      expect(form().get('rating').value).toBe(4);
    });
  });
});
