/**
 * Intl locale for an app language. English is en-GB, matching the date pipe.
 * Gym catalogs (`de-gym`) use the same locale as the base language.
 */
const INTL_LOCALES: Record<string, string> = {
  de: 'de-DE',
  en: 'en-GB',
  fr: 'fr-FR',
  it: 'it-IT',
  nl: 'nl-NL',
};

export function appIntlLocale(language: string | null | undefined): string {
  const code = (language ?? 'en').replace(/-gym$/, '').split('-')[0];
  return INTL_LOCALES[code] ?? INTL_LOCALES.en;
}
