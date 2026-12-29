import { FormBuilder } from '@angular/forms';
import {
  ClosureSchedule,
  ClosureScheduleType,
} from '../../../models/closure-schedule';
import {
  annualScheduleReferenceYear,
  applyCurrentYearToMonthDay,
  buildClosureScheduleDialogForm,
  dateToMonthDay,
  formatScheduleSummary,
  monthDayToDate,
  normalizeAnnualPickerDate,
  patchClosureScheduleDialogForm,
  readClosureScheduleFromDialogForm,
} from './scheduled-closure-form';

function schedule(patch: Partial<ClosureSchedule>): ClosureSchedule {
  return Object.assign(new ClosureSchedule(), patch);
}

describe('scheduled-closure-form', () => {
  const fb = new FormBuilder();
  const year = new Date().getFullYear();

  it('uses the current year as the annual reference year', () => {
    expect(annualScheduleReferenceYear()).toBe(year);
  });

  describe('month/day helpers', () => {
    it('converts month/day to a date in the reference year', () => {
      expect(monthDayToDate(3, 15)).toEqual(new Date(year, 2, 15));
      expect(monthDayToDate(null, 15)).toBeNull();
      expect(monthDayToDate(3, undefined)).toBeNull();
    });

    it('moves picker dates into the reference year', () => {
      expect(normalizeAnnualPickerDate(new Date(2001, 6, 4))).toEqual(
        new Date(year, 6, 4),
      );
      expect(applyCurrentYearToMonthDay(new Date(1999, 0, 31))).toEqual(
        new Date(year, 0, 31),
      );
      expect(normalizeAnnualPickerDate(null)).toBeNull();
    });

    it('reads month/day from a date', () => {
      expect(dateToMonthDay(new Date(2020, 11, 24))).toEqual({
        month: 12,
        day: 24,
      });
      expect(dateToMonthDay(undefined)).toEqual({ month: null, day: null });
    });
  });

  describe('buildClosureScheduleDialogForm', () => {
    it('defaults to an empty annual schedule', () => {
      const form = buildClosureScheduleDialogForm(fb);
      expect(form.getRawValue()).toEqual({
        scheduleType: ClosureScheduleType.ANNUAL,
        reason: null,
        startDate: null,
        endDate: null,
      });
    });

    it('loads annual month/day values', () => {
      const form = buildClosureScheduleDialogForm(fb, {
        scheduleType: ClosureScheduleType.ANNUAL,
        startMonth: 2,
        startDay: 1,
        endMonth: 6,
        endDay: 30,
        reason: 'Nesting',
      });
      expect(form.getRawValue()).toEqual({
        scheduleType: ClosureScheduleType.ANNUAL,
        reason: 'Nesting',
        startDate: new Date(year, 1, 1),
        endDate: new Date(year, 5, 30),
      });
    });

    it('loads fixed dates as local calendar days', () => {
      const form = buildClosureScheduleDialogForm(fb, {
        scheduleType: ClosureScheduleType.FIXED,
        startDate: '2026-03-01',
        endDate: '2026-04-15',
      });
      expect(form.value.startDate).toEqual(new Date(2026, 2, 1));
      expect(form.value.endDate).toEqual(new Date(2026, 3, 15));
    });

    it('has no dates for permanent closures', () => {
      const form = buildClosureScheduleDialogForm(fb, {
        scheduleType: ClosureScheduleType.PERMANENT,
        startMonth: 1,
        startDay: 1,
      });
      expect(form.value.startDate).toBeNull();
      expect(form.value.endDate).toBeNull();
    });

    it('requires a schedule type', () => {
      const form = buildClosureScheduleDialogForm(fb);
      form.patchValue({ scheduleType: null });
      expect(form.get('scheduleType')!.hasError('required')).toBe(true);
    });
  });

  describe('read/patch round trip', () => {
    it('writes month/day only for annual schedules', () => {
      const form = buildClosureScheduleDialogForm(fb, {
        scheduleType: ClosureScheduleType.ANNUAL,
        startMonth: 2,
        startDay: 1,
        endMonth: 6,
        endDay: 30,
      });
      const target = schedule({ startDate: '2020-01-01' });
      readClosureScheduleFromDialogForm(form, target);
      expect(target).toMatchObject({
        scheduleType: ClosureScheduleType.ANNUAL,
        startMonth: 2,
        startDay: 1,
        endMonth: 6,
        endDay: 30,
        startDate: null,
        endDate: null,
        reason: null,
      });
    });

    it('writes ISO dates only for fixed schedules', () => {
      const form = buildClosureScheduleDialogForm(fb);
      patchClosureScheduleDialogForm(
        form,
        schedule({
          scheduleType: ClosureScheduleType.FIXED,
          startDate: '2026-03-01',
          endDate: '2026-04-15',
          reason: 'Works',
        }),
      );
      const target = schedule({ startMonth: 5 });
      readClosureScheduleFromDialogForm(form, target);
      expect(target).toMatchObject({
        scheduleType: ClosureScheduleType.FIXED,
        startDate: '2026-03-01',
        endDate: '2026-04-15',
        reason: 'Works',
        startMonth: null,
        endMonth: null,
      });
    });

    it('clears all dates for permanent schedules', () => {
      const form = buildClosureScheduleDialogForm(fb, {
        scheduleType: ClosureScheduleType.ANNUAL,
        startMonth: 2,
        startDay: 1,
      });
      form.patchValue({ scheduleType: ClosureScheduleType.PERMANENT });
      const target = schedule({});
      readClosureScheduleFromDialogForm(form, target);
      expect(target).toMatchObject({
        scheduleType: ClosureScheduleType.PERMANENT,
        startMonth: null,
        startDay: null,
        startDate: null,
        endDate: null,
      });
    });
  });

  describe('formatScheduleSummary', () => {
    it('formats annual ranges with the reason', () => {
      expect(
        formatScheduleSummary(
          schedule({
            scheduleType: ClosureScheduleType.ANNUAL,
            startMonth: 2,
            startDay: 1,
            endMonth: 6,
            endDay: 30,
            reason: 'Nesting',
          }),
        ),
      ).toBe('01.02. – 30.06. · Nesting');
    });

    it('formats fixed ranges with two-digit years', () => {
      expect(
        formatScheduleSummary(
          schedule({
            scheduleType: ClosureScheduleType.FIXED,
            startDate: '2026-03-01',
            endDate: '2027-04-15',
          }),
        ),
      ).toBe('01.03.26 – 15.04.27');
    });

    it('shows only the reason for incomplete or permanent schedules', () => {
      expect(
        formatScheduleSummary(
          schedule({
            scheduleType: ClosureScheduleType.ANNUAL,
            startMonth: 2,
            reason: 'Why',
          }),
        ),
      ).toBe('Why');
      expect(
        formatScheduleSummary(
          schedule({ scheduleType: ClosureScheduleType.PERMANENT }),
        ),
      ).toBe('');
    });
  });
});
