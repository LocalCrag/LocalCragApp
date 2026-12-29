import { lucideNameFromPrimeIcon, sharedLucideIcons } from './prime-icon';

describe('lucideNameFromPrimeIcon', () => {
  it('returns null for empty input', () => {
    expect(lucideNameFromPrimeIcon(null)).toBeNull();
    expect(lucideNameFromPrimeIcon(undefined)).toBeNull();
    expect(lucideNameFromPrimeIcon('')).toBeNull();
  });

  it('passes lucide names through', () => {
    expect(lucideNameFromPrimeIcon('lucideStar')).toBe('lucideStar');
  });

  it('maps Prime class strings and skips pi-fw', () => {
    expect(lucideNameFromPrimeIcon('pi pi-fw pi-cog')).toBe('lucideSettings');
    expect(lucideNameFromPrimeIcon('pi-home')).toBe('lucideHouse');
  });

  it('returns null for unknown or missing tokens', () => {
    expect(lucideNameFromPrimeIcon('pi pi-unknown')).toBeNull();
    expect(lucideNameFromPrimeIcon('pi pi-fw')).toBeNull();
  });

  it('only maps to registered icons', () => {
    const tokens = [
      'pi-align-center',
      'pi-align-justify',
      'pi-align-left',
      'pi-align-right',
      'pi-angle-down',
      'pi-angle-right',
      'pi-angle-up',
      'pi-ban',
      'pi-bars',
      'pi-book',
      'pi-building',
      'pi-calendar',
      'pi-camera',
      'pi-chart-bar',
      'pi-chart-line',
      'pi-check',
      'pi-check-circle',
      'pi-check-square',
      'pi-clock',
      'pi-cloud',
      'pi-cog',
      'pi-comments',
      'pi-copy',
      'pi-envelope',
      'pi-eraser',
      'pi-exclamation-circle',
      'pi-exclamation-triangle',
      'pi-expand',
      'pi-eye',
      'pi-eye-slash',
      'pi-globe',
      'pi-file',
      'pi-file-edit',
      'pi-flag',
      'pi-folder',
      'pi-image',
      'pi-home',
      'pi-images',
      'pi-instagram',
      'pi-info-circle',
      'pi-link',
      'pi-list',
      'pi-list-check',
      'pi-map',
      'pi-map-marker',
      'pi-megaphone',
      'pi-objects-column',
      'pi-palette',
      'pi-pencil',
      'pi-plus',
      'pi-question-circle',
      'pi-refresh',
      'pi-replay',
      'pi-search',
      'pi-send',
      'pi-shield',
      'pi-shopping-bag',
      'pi-sign-out',
      'pi-sliders-h',
      'pi-star',
      'pi-sun',
      'pi-times',
      'pi-trash',
      'pi-trophy',
      'pi-upload',
      'pi-user',
      'pi-user-edit',
      'pi-users',
      'pi-video',
      'pi-wallet',
      'pi-youtube',
    ];
    for (const token of tokens) {
      const name = lucideNameFromPrimeIcon(token);
      expect(name, token).not.toBeNull();
      expect(Object.keys(sharedLucideIcons), token).toContain(name);
    }
  });
});
