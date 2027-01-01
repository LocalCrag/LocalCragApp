import { FormControl, FormGroup } from '@angular/forms';
import { ClosureScheduleType } from '../../models/closure-schedule';
import {
  annualClosureEndDateValidator,
  annualMonthDaysCoverEntireYear,
} from './annual-closure-end-date.validator';

describe('annualMonthDaysCoverEntireYear', () => {
  beforeEach(() => {
    // Days after the switch to summer time are 23 hours away from the previous local midnight.
    vi.stubEnv('TZ', 'Europe/Berlin');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('should detect a window that covers the whole year across the summer time switch', () => {
    expect(annualMonthDaysCoverEntireYear(3, 27, 3, 26)).toBe(true);
  });

  it('should accept a window that leaves one open day across the summer time switch', () => {
    expect(annualMonthDaysCoverEntireYear(3, 27, 3, 25)).toBe(false);
  });

  it('should detect a window from January 1 to December 31', () => {
    expect(annualMonthDaysCoverEntireYear(1, 1, 12, 31)).toBe(true);
  });

  it('should detect a wrapping window that ends the day before it starts', () => {
    expect(annualMonthDaysCoverEntireYear(11, 1, 10, 31)).toBe(true);
    expect(annualMonthDaysCoverEntireYear(3, 1, 2, 29)).toBe(true);
  });

  it('should accept windows that leave open days', () => {
    expect(annualMonthDaysCoverEntireYear(11, 1, 10, 30)).toBe(false);
    expect(annualMonthDaysCoverEntireYear(3, 1, 2, 28)).toBe(false);
    expect(annualMonthDaysCoverEntireYear(6, 1, 6, 1)).toBe(false);
  });
});

describe('annualClosureEndDateValidator', () => {
  const buildGroup = (startDate: Date, endDate: Date) =>
    new FormGroup({
      scheduleType: new FormControl(ClosureScheduleType.ANNUAL),
      startDate: new FormControl(startDate),
      endDate: new FormControl(endDate, [annualClosureEndDateValidator()]),
    });

  beforeEach(() => {
    vi.stubEnv('TZ', 'Europe/Berlin');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('should reject local picker dates that cover the whole year', () => {
    const group = buildGroup(new Date(2026, 2, 27), new Date(2026, 2, 26));
    group.controls.endDate.updateValueAndValidity();

    expect(group.controls.endDate.errors).toEqual({
      annualCoversEntireYear: true,
    });
  });

  it('should accept local picker dates that leave one open day', () => {
    const group = buildGroup(new Date(2026, 2, 27), new Date(2026, 2, 25));
    group.controls.endDate.updateValueAndValidity();

    expect(group.controls.endDate.errors).toBeNull();
  });
});
