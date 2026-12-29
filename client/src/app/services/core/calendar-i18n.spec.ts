import { calendarI18nFor } from './calendar-i18n';

describe('calendarI18nFor', () => {
  it('starts every week on Monday', () => {
    for (const lang of ['de', 'en', 'fr', 'it', 'nl']) {
      expect(calendarI18nFor(lang).firstDayOfWeek!()).toBe(1);
    }
  });

  it('uses German labels for de and de-gym', () => {
    for (const lang of ['de', 'de-gym']) {
      const i18n = calendarI18nFor(lang);
      expect(i18n.labelPrevious!()).toBe('Vorheriger Monat');
      expect(i18n.labelNext!()).toBe('Nächster Monat');
      expect(i18n.formatHeader!(2, 2026)).toBe('März 2026');
    }
  });

  it('falls back to English for null and unknown languages', () => {
    for (const lang of [null, undefined, 'xx', '-gym']) {
      const i18n = calendarI18nFor(lang);
      expect(i18n.labelPrevious!()).toBe('Previous month');
      expect(i18n.formatHeader!(0, 2026)).toBe('January 2026');
    }
  });

  it('formats weekdays starting from Sunday index 0', () => {
    const i18n = calendarI18nFor('en');
    expect(i18n.labelWeekday!(0)).toBe('Sunday');
    expect(i18n.labelWeekday!(1)).toBe('Monday');
    expect(i18n.formatWeekdayName!(1)).toBe('Mon');
  });

  it('lists twelve short month names', () => {
    const months = calendarI18nFor('fr').months!();
    expect(months.length).toBe(12);
    expect(months[0]).toBe('janv.');
    expect(calendarI18nFor('nl').formatMonth!(4)).toBe('mei');
    expect(calendarI18nFor('it').formatYear!(2030)).toBe('2030');
  });
});
