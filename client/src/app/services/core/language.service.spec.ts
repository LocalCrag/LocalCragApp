import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import { provideMockActions } from '@ngrx/effects/testing';
import { Action } from '@ngrx/store';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { Observable, of, Subject } from 'rxjs';
import { newAuthCredentials } from '../../ngrx/actions/auth.actions';
import {
  selectGymMode,
  selectInstanceLanguage,
} from '../../ngrx/selectors/instance-settings.selectors';
import { LanguageService } from './language.service';

const KEY = 'preferredLanguage';

describe('LanguageService', () => {
  let actions$: Subject<Action>;
  let store: MockStore;
  let transloco: {
    load: ReturnType<typeof vi.fn>;
    setActiveLang: ReturnType<typeof vi.fn>;
    setFallbackLangForMissingTranslation: ReturnType<typeof vi.fn>;
  };
  let loadResult: () => Observable<unknown>;

  function create(browserLanguage = 'fr-FR'): LanguageService {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue(browserLanguage);
    actions$ = new Subject<Action>();
    loadResult = () => of({});
    transloco = {
      load: vi.fn(() => loadResult()),
      setActiveLang: vi.fn(),
      setFallbackLangForMissingTranslation: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: TranslocoService, useValue: transloco },
        provideMockStore({
          selectors: [
            { selector: selectInstanceLanguage, value: null },
            { selector: selectGymMode, value: false },
          ],
        }),
        provideMockActions(() => actions$),
      ],
    });
    store = TestBed.inject(MockStore);
    return TestBed.inject(LanguageService);
  }

  beforeEach(() => localStorage.removeItem(KEY));
  afterEach(() => {
    localStorage.removeItem(KEY);
    vi.restoreAllMocks();
  });

  describe('calculatedLanguage', () => {
    it('uses a supported browser language over the instance language', () => {
      const service = create('fr-FR');
      service.setInstanceLanguage('de', true);
      expect(service.browserLanguage).toBe('fr');
      expect(service.calculatedLanguage).toBe('fr');
    });

    it('ignores unsupported browser languages', () => {
      const service = create('es-ES');
      service.setInstanceLanguage('de', true);
      expect(service.browserLanguage).toBeNull();
      expect(service.calculatedLanguage).toBe('de');
    });

    it('prefers the preferred language, then the user language', () => {
      const service = create('fr-FR');
      service.setInstanceLanguage('de', true);
      service.setPreferredLanguage('it', true);
      expect(service.calculatedLanguage).toBe('it');
      service.setUserLanguage('nl');
      expect(service.calculatedLanguage).toBe('nl');
    });
  });

  describe('changeLanguage', () => {
    it('loads every scope before activating the language', () => {
      const service = create();
      const rendered: (string | null)[] = [];
      service.renderedLanguage$.subscribe((l) => rendered.push(l));

      service.changeLanguage().subscribe();

      expect(transloco.load.mock.calls.map((c) => c[0])).toEqual([
        'fr',
        'crag/fr',
        'sector/fr',
        'area/fr',
        'line/fr',
        'topoImage/fr',
        'linePath/fr',
        'maps/fr',
        'closableForm/fr',
        'topoQuality/fr',
      ]);
      expect(
        transloco.setFallbackLangForMissingTranslation,
      ).toHaveBeenCalledWith({ fallbackLang: 'fr' });
      expect(transloco.setActiveLang).toHaveBeenCalledWith('fr');
      expect(rendered).toEqual([null, 'fr']);
    });

    it('does nothing when the language is already rendered', () => {
      const service = create();
      service.changeLanguage().subscribe();
      transloco.load.mockClear();
      service.changeLanguage().subscribe();
      expect(transloco.load).not.toHaveBeenCalled();
    });

    it('activates only after the catalogs are loaded', () => {
      const service = create();
      const loads = new Subject<unknown>();
      loadResult = () => loads;
      let ready = false;
      service.changeLanguage().subscribe();
      service.whenTranslationsReady().subscribe(() => (ready = true));
      expect(transloco.setActiveLang).not.toHaveBeenCalled();
      expect(ready).toBe(false);

      loads.next({});
      loads.complete();
      expect(transloco.setActiveLang).toHaveBeenCalledWith('fr');
      expect(ready).toBe(true);
    });

    it('reports ready immediately without pending loads', () => {
      const service = create();
      let ready = false;
      service.whenTranslationsReady().subscribe(() => (ready = true));
      expect(ready).toBe(true);
    });

    it('renders the gym catalog in gym mode', () => {
      const service = create();
      store.overrideSelector(selectGymMode, true);
      store.refreshState();
      service.initApp('de').subscribe();
      expect(transloco.setActiveLang).toHaveBeenCalledWith('fr-gym');
    });

    it('loads the base and the gym catalog of every scope in gym mode', () => {
      const service = create();
      store.overrideSelector(selectGymMode, true);
      store.refreshState();
      service.initApp('de').subscribe();
      const loaded = transloco.load.mock.calls.map((c) => c[0]);
      for (const scope of [
        '',
        'crag/',
        'sector/',
        'area/',
        'line/',
        'topoImage/',
        'linePath/',
        'maps/',
        'closableForm/',
        'topoQuality/',
      ]) {
        expect(loaded).toContain(`${scope}fr`);
        expect(loaded).toContain(`${scope}fr-gym`);
      }
      // Keys missing from a gym file fall back to the base language.
      expect(
        transloco.setFallbackLangForMissingTranslation,
      ).toHaveBeenCalledWith({ fallbackLang: 'fr' });
    });

    it('switches between gym and base catalogs when gym mode changes', () => {
      const service = create();
      service.initApp('de').subscribe();
      expect(transloco.setActiveLang).toHaveBeenLastCalledWith('fr');

      store.overrideSelector(selectGymMode, true);
      store.refreshState();
      expect(transloco.setActiveLang).toHaveBeenLastCalledWith('fr-gym');

      store.overrideSelector(selectGymMode, false);
      store.refreshState();
      expect(transloco.setActiveLang).toHaveBeenLastCalledWith('fr');
    });

    it('keeps the gym catalog when the language changes', () => {
      const service = create();
      store.overrideSelector(selectGymMode, true);
      store.refreshState();
      service.initApp('de').subscribe();
      service.setPreferredLanguage('it');
      expect(transloco.setActiveLang).toHaveBeenLastCalledWith('it-gym');
    });
  });

  describe('persistence', () => {
    it('stores preferred and user languages', () => {
      const service = create();
      service.setPreferredLanguage('it', true);
      expect(localStorage.getItem(KEY)).toBe('it');
      service.setUserLanguage('nl');
      expect(localStorage.getItem(KEY)).toBe('nl');
      expect(transloco.setActiveLang).toHaveBeenLastCalledWith('nl');
    });

    it('restores the stored language without switching yet', () => {
      localStorage.setItem(KEY, 'it');
      const service = create();
      service.restorePreferredLanguage();
      expect(service.calculatedLanguage).toBe('it');
      expect(transloco.setActiveLang).not.toHaveBeenCalled();
    });

    it('ignores an unsupported stored language', () => {
      localStorage.setItem(KEY, 'xx');
      const service = create('fr-FR');
      service.restorePreferredLanguage();
      expect(service.calculatedLanguage).toBe('fr');
    });
  });

  describe('initApp', () => {
    it('renders the stored language and follows instance and login changes', () => {
      localStorage.setItem(KEY, 'it');
      const service = create('es-ES');
      service.initApp('de').subscribe();
      expect(transloco.setActiveLang).toHaveBeenLastCalledWith('it');

      actions$.next(
        newAuthCredentials({
          loginResponse: { user: { accountLanguage: 'nl' } },
          fromAutoLogin: false,
          initialCredentials: true,
        } as never),
      );
      expect(transloco.setActiveLang).toHaveBeenLastCalledWith('nl');
    });

    it('applies the account language when a session is restored', () => {
      localStorage.setItem(KEY, 'en');
      const service = create('es-ES');
      service.initApp('de').subscribe();
      expect(transloco.setActiveLang).toHaveBeenLastCalledWith('en');

      // Auto-login and the login after a password reset only dispatch newAuthCredentials.
      actions$.next(
        newAuthCredentials({
          loginResponse: { user: { accountLanguage: 'nl' } },
          fromAutoLogin: true,
          initialCredentials: true,
        } as never),
      );
      expect(transloco.setActiveLang).toHaveBeenLastCalledWith('nl');
      expect(localStorage.getItem(KEY)).toBe('nl');
    });

    it('keeps the current language when the account has none', () => {
      localStorage.setItem(KEY, 'it');
      const service = create('es-ES');
      service.initApp('de').subscribe();

      actions$.next(
        newAuthCredentials({
          loginResponse: { user: {} },
          fromAutoLogin: true,
          initialCredentials: true,
        } as never),
      );
      expect(transloco.setActiveLang).toHaveBeenLastCalledWith('it');
      expect(localStorage.getItem(KEY)).toBe('it');
    });

    it('switches when the instance language changes and nothing else is set', () => {
      const service = create('es-ES');
      service.initApp('de').subscribe();
      expect(transloco.setActiveLang).toHaveBeenLastCalledWith('de');
      store.overrideSelector(selectInstanceLanguage, 'en');
      store.refreshState();
      expect(transloco.setActiveLang).toHaveBeenLastCalledWith('en');
    });
  });
});
