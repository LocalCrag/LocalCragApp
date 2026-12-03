import {
  ApplicationConfig,
  ErrorHandler,
  inject,
  Injectable,
  Injector,
  LOCALE_ID,
  provideAppInitializer,
} from '@angular/core';
import {
  provideRouter,
  Router,
  withNavigationErrorHandler,
} from '@angular/router';
import { appRoutes } from './app.routes';
import {
  HTTP_INTERCEPTORS,
  HttpClient,
  provideHttpClient,
  withInterceptorsFromDi,
  withXhr,
} from '@angular/common/http';
import { ErrorHandlerInterceptor } from '../../utility/http-interceptors/error.interceptor';
import { LocalCragErrorHandler } from '../../services/core/local-crag-error-handler';
import { ErrorHandlerService } from '../../services/core/error-handler.service';
import { CredentialsInterceptor } from '../../utility/http-interceptors/credentials.interceptor';
import { ContentTypeInterceptor } from '../../utility/http-interceptors/content-type.interceptor';
import { TopoPointsInterceptor } from '../../utility/http-interceptors/topo-points.interceptor';
import { environment } from '../../../environments/environment';
import * as Sentry from '@sentry/angular';
import { ThemeService } from '../../services/core/theme.service';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import {
  provideTransloco,
  Translation,
  TranslocoLoader,
} from '@jsverse/transloco';
import { provideStore, Store } from '@ngrx/store';
import { InstanceSettingsService } from '../../services/crud/instance-settings.service';
import { TrackingConsentService } from '../../services/core/tracking-consent.service';
import { MenuItemsService } from '../../services/crud/menu-items.service';
import { concatMap } from 'rxjs';
import { map } from 'rxjs/operators';
import { updateInstanceSettings } from '../../ngrx/actions/instance-settings.actions';
import { setRootInjector } from './root-injector';
import { metaReducers, reducers } from '../../ngrx/reducers';
import { provideStoreDevtools } from '@ngrx/store-devtools';
import { provideEffects } from '@ngrx/effects';
import { AuthEffects } from 'src/app/ngrx/effects/auth.effects';
import { DeviceEffects } from 'src/app/ngrx/effects/device.effects';
import { AppLevelAlertsEffects } from 'src/app/ngrx/effects/app-level-alerts.effects';
import { NotificationsEffects } from '../../ngrx/effects/notifications.effects';
import { provideMatomo } from 'ngx-matomo-client';
import { MentionResolver } from '../shared/components/wysiwyg-editor/mention-resolver';
import { provideTranslocoMessageformat } from '@jsverse/transloco-messageformat';
import { provideCalendarI18n } from '../../services/core/calendar-i18n';
import { LanguageService } from '../../services/core/language.service';
import { readLocalStorageItem } from '../../utility/local-storage';

/**
 * Transloco HTTP loader.
 */
@Injectable({ providedIn: 'root' })
export class TranslocoHttpLoader implements TranslocoLoader {
  private http = inject(HttpClient);

  /**
   * Loads the translations file for the given language key.
   *
   * @param lang Language key.
   */
  getTranslation(lang: string) {
    return this.http.get<Translation>(
      `/assets/i18n/${lang}.json?v=${encodeURIComponent(environment.version)}`,
    );
  }
}

/**
 * Initializes instance settings and language on app startup.
 * @param instanceSettingsService
 * @param languageService
 * @param store
 */
const initInstanceSettingsAndLanguage = (
  instanceSettingsService: InstanceSettingsService,
  languageService: LanguageService,
  store: Store,
  tracking: TrackingConsentService,
) => {
  return () => {
    return instanceSettingsService.getInstanceSettings().pipe(
      map((instanceSettings) => {
        store.dispatch(updateInstanceSettings({ settings: instanceSettings }));
        tracking.rememberSettings(instanceSettings);
        return instanceSettings.language;
      }),
      concatMap(languageService.initApp.bind(languageService)),
    );
  };
};

const preloadMenus = (menuItemsService: MenuItemsService) => {
  return () => {
    return menuItemsService.getMenuItems();
  };
};

export function localeFactory(): string {
  return (
    readLocalStorageItem('preferredLanguage') || navigator.language || 'de'
  );
}

export const appConfig: ApplicationConfig = {
  providers: [
    {
      provide: ErrorHandler,
      useClass: LocalCragErrorHandler,
    },
    {
      provide: Sentry.TraceService,
      deps: [Router],
    },
    provideAppInitializer(() => {
      inject(Sentry.TraceService);
      return Promise.resolve();
    }),
    provideAppInitializer(() => {
      inject(ThemeService).init();
      setRootInjector(inject(Injector));
      return Promise.resolve();
    }),
    provideRouter(
      appRoutes,
      withNavigationErrorHandler((navigationError) => {
        inject(ErrorHandlerService).handleClientError(
          navigationError.error ?? navigationError,
        );
      }),
    ),
    {
      provide: HTTP_INTERCEPTORS,
      useClass: ErrorHandlerInterceptor,
      multi: true,
    },
    {
      provide: HTTP_INTERCEPTORS,
      useClass: CredentialsInterceptor,
      multi: true,
    },
    {
      provide: HTTP_INTERCEPTORS,
      useClass: ContentTypeInterceptor,
      multi: true,
    },
    {
      provide: HTTP_INTERCEPTORS,
      useClass: TopoPointsInterceptor,
      multi: true,
    },
    {
      provide: LOCALE_ID,
      useFactory: localeFactory,
    },
    provideHttpClient(withXhr(), withInterceptorsFromDi()),
    provideAnimationsAsync(),
    provideTransloco({
      config: {
        availableLangs: [
          'de',
          'de-gym',
          'en',
          'en-gym',
          'fr',
          'fr-gym',
          'it',
          'it-gym',
          'nl',
          'nl-gym',
        ],
        defaultLang: 'de',
        fallbackLang: 'en',
        prodMode: environment.production,
        reRenderOnLangChange: true,
        missingHandler: {
          useFallbackTranslation: true,
        },
      },
      loader: TranslocoHttpLoader,
    }),
    provideAppInitializer(() => {
      const initializerFn = initInstanceSettingsAndLanguage(
        inject(InstanceSettingsService),
        inject(LanguageService),
        inject(Store),
        inject(TrackingConsentService),
      );
      return initializerFn();
    }),
    ...provideCalendarI18n(),
    provideAppInitializer(() => {
      const initializerFn = preloadMenus(inject(MenuItemsService));
      return initializerFn();
    }),
    provideAppInitializer(() => {
      inject(MentionResolver).start();
      return Promise.resolve();
    }),
    provideStore(reducers, { metaReducers }),
    provideStoreDevtools({
      maxAge: 25,
      logOnly: environment.production,
      connectInZone: false,
    }),
    provideEffects([
      AuthEffects,
      DeviceEffects,
      AppLevelAlertsEffects,
      NotificationsEffects,
    ]),
    provideMatomo({
      mode: 'deferred',
    }),
    provideTranslocoMessageformat(),
  ],
};
