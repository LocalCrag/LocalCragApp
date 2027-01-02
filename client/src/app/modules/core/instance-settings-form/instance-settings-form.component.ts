import {
  Component,
  OnInit,
  signal,
  ViewChild,
  ViewEncapsulation,
  inject,
  DestroyRef,
  ErrorHandler,
} from '@angular/core';
import { FormDirective } from '../../shared/forms/form.directive';
import {
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { LoadingState } from '../../../enums/loading-state';
import { Store } from '@ngrx/store';
import { Router } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { switchMap } from 'rxjs/operators';
import { of } from 'rxjs';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { NOTIFICATIONS } from '../../../utility/notifications';
import {
  InstanceSettings,
  type InstanceSettingsPatch,
  rankingPastWeeksToForm,
} from '../../../models/instance-settings';
import { InstanceSettingsService } from '../../../services/crud/instance-settings.service';
import { UploadService } from '../../../services/crud/upload.service';
import { updateInstanceSettings } from '../../../ngrx/actions/instance-settings.actions';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PageTitleService } from '../../../services/core/page-title.service';
import {
  ChromeTab,
  ChromeTabsComponent,
} from '../../shared/components/chrome-tabs/chrome-tabs.component';
import { InstanceSettingsGeneralTabComponent } from './instance-settings-general-tab.component';
import { InstanceSettingsAppearanceTabComponent } from './instance-settings-appearance-tab.component';
import { InstanceSettingsAnalyticsTabComponent } from './instance-settings-analytics-tab.component';
import { InstanceSettingsMapsTabComponent } from './instance-settings-maps-tab.component';
import { InstanceSettingsStorageTabComponent } from './instance-settings-storage-tab.component';
import { httpsUrlValidator } from '../../../utility/validators/http-url.validator';
import { createGeneralFormGroup } from './instance-settings-general-form';
import {
  createMapsFormGroup,
  populateMapsFormGroup,
  serializeMapsFormGroup,
} from './instance-settings-maps-form';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

type SettingsTabId =
  'general' | 'storage' | 'appearance' | 'analytics' | 'maps';

@Component({
  selector: 'lc-instance-settings-form',
  imports: [
    ReactiveFormsModule,
    FormDirective,
    ChromeTabsComponent,
    InstanceSettingsGeneralTabComponent,
    InstanceSettingsAppearanceTabComponent,
    InstanceSettingsAnalyticsTabComponent,
    InstanceSettingsMapsTabComponent,
    InstanceSettingsStorageTabComponent,
    LoadErrorComponent,
  ],
  templateUrl: './instance-settings-form.component.html',
  styleUrl: './instance-settings-form.component.scss',
  encapsulation: ViewEncapsulation.None,
})
export class InstanceSettingsFormComponent implements OnInit {
  @ViewChild(FormDirective) formDirective: FormDirective;

  public instanceSettingsForm: FormGroup;
  public readonly loadingState = signal(LoadingState.INITIAL_LOADING);
  /** True after the settings could not be loaded, until they are asked for again. */
  public readonly loadFailed = signal(false);
  public loadingStates = LoadingState;
  public instanceSettings: InstanceSettings;
  public activeTab: SettingsTabId = 'general';
  public readonly settingsTabs = signal<ChromeTab[]>([]);
  public saveGeneralTab = () => this.saveTab('general');
  public saveStorageTab = () => this.saveTab('storage');
  public saveAppearanceTab = () => this.saveTab('appearance');
  public saveAnalyticsTab = () => this.saveTab('analytics');
  public saveMapsTab = () => this.saveTab('maps');

  private fb = inject(FormBuilder);
  private store = inject(Store);
  private router = inject(Router);
  private instanceSettingsService = inject(InstanceSettingsService);
  private uploadService = inject(UploadService);
  private translocoService = inject(TranslocoService);
  private pageTitleService = inject(PageTitleService);
  private destroyRef = inject(DestroyRef);
  private errorHandler = inject(ErrorHandler);

  ngOnInit() {
    this.pageTitleService.setTitle(
      this.translocoService.translate(
        marker('instanceSettings.instanceSettingsForm.editInstanceSettings'),
      ),
    );
    this.refreshSettingsTabs();
    this.translocoService.langChanges$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.refreshSettingsTabs());
    this.buildForm();

    this.instanceSettingsForm.disable();
    this.loadInstanceSettings();
  }

  /** Loads the settings. Also called to try again after a failed load. */
  loadInstanceSettings(): void {
    this.loadFailed.set(false);
    this.instanceSettingsService.getInstanceSettings().subscribe({
      next: (instanceSettings) => {
        this.instanceSettings = instanceSettings;
        this.setFormValue();
        this.loadingState.set(LoadingState.DEFAULT);
      },
      error: (e) => {
        if (e.status === 404) {
          this.router.navigate(['/not-found']);
          return;
        }
        this.loadFailed.set(true);
        // An ended session is dealt with by the auth state.
        if (e.status !== 401) {
          this.errorHandler.handleError(e);
        }
      },
    });
  }

  onSettingsTab(tab: string): void {
    if (
      tab === 'general' ||
      tab === 'appearance' ||
      tab === 'analytics' ||
      tab === 'maps' ||
      tab === 'storage'
    ) {
      this.activeTab = tab;
    }
  }

  /**
   * Keys built at runtime, listed for transloco-keys-manager:
   * t(instanceSettings.instanceSettingsForm.commonSettings)
   * t(instanceSettings.instanceSettingsForm.imagesSettings)
   * t(instanceSettings.instanceSettingsForm.matomoSettings)
   * t(instanceSettings.instanceSettingsForm.mapSettings)
   * t(instanceSettings.instanceSettingsForm.storageSettings)
   */
  private refreshSettingsTabs(): void {
    const label = (key: string) =>
      this.translocoService.translate(
        `instanceSettings.instanceSettingsForm.${key}`,
      );
    this.settingsTabs.set([
      { id: 'general', label: label('commonSettings') },
      { id: 'appearance', label: label('imagesSettings') },
      { id: 'analytics', label: label('matomoSettings') },
      { id: 'maps', label: label('mapSettings') },
      { id: 'storage', label: label('storageSettings') },
    ]);
  }

  mapsGroup(): FormGroup {
    return this.instanceSettingsForm.get('maps') as FormGroup;
  }

  generalGroup(): FormGroup {
    return this.instanceSettingsForm.get('general') as FormGroup;
  }

  storageGroup(): FormGroup {
    return this.instanceSettingsForm.get('storage') as FormGroup;
  }

  appearanceGroup(): FormGroup {
    return this.instanceSettingsForm.get('appearance') as FormGroup;
  }

  analyticsGroup(): FormGroup {
    return this.instanceSettingsForm.get('analytics') as FormGroup;
  }

  private buildForm() {
    this.instanceSettingsForm = this.fb.group({
      general: createGeneralFormGroup(this.fb),
      storage: this.fb.group({
        videoUploadsEnabled: [false],
      }),
      appearance: this.fb.group({
        logoImage: [null],
        darkLogoImage: [null],
        faviconImage: [null],
        bgImage: [null],
        arrowColor: [null],
        arrowTextColor: [null],
        arrowHighlightColor: [null],
        arrowHighlightTextColor: [null],
        colorLinesByScale: [false],
        barChartColor: [null],
        barChartAccentColor: [null],
        darkBarChartColor: [null],
        darkBarChartAccentColor: [null],
      }),
      analytics: this.fb.group({
        matomoTrackerUrl: [
          null,
          [Validators.maxLength(120), httpsUrlValidator()],
        ],
        matomoSiteId: [null, [Validators.maxLength(120)]],
        condicasterApiKey: [null, [Validators.maxLength(512)]],
      }),
      maps: createMapsFormGroup(this.fb),
    });
  }

  /**
   * Writes the loaded settings into the form. After saving one tab, only that
   * tab is written, so unsaved edits in the other tabs are kept.
   */
  private setFormValue(tab?: SettingsTabId) {
    if (!tab) {
      this.instanceSettingsForm.enable();
    }
    if (!tab || tab === 'maps') {
      populateMapsFormGroup(this.fb, this.mapsGroup(), this.instanceSettings);
    }
    const value = {
      general: {
        instanceName: this.instanceSettings.instanceName,
        copyrightOwner: this.instanceSettings.copyrightOwner,
        mailGreeting: this.instanceSettings.mailGreeting,
        gymMode: this.instanceSettings.gymMode,
        landingPage: this.instanceSettings.landingPage,
        landingPageSlug: this.instanceSettings.landingPageSlug,
        skippedHierarchicalLayers:
          this.instanceSettings.skippedHierarchicalLayers,
        displayUserGrades: this.instanceSettings.displayUserGrades,
        displayUserRatings: this.instanceSettings.displayUserRatings,
        noClosedProjects: this.instanceSettings.noClosedProjects,
        suggestionsEnabled: this.instanceSettings.suggestionsEnabled,
        moderatorGameEnabled: this.instanceSettings.moderatorGameEnabled,
        softGating: this.instanceSettings.softGating,
        faDefaultFormat: this.instanceSettings.faDefaultFormat,
        defaultStartingPosition: this.instanceSettings.defaultStartingPosition,
        rankingPastWeeks: rankingPastWeeksToForm(
          this.instanceSettings.rankingPastWeeks,
        ),
        language: this.instanceSettings.language,
        timezone: this.instanceSettings.timezone,
      },
      storage: {
        videoUploadsEnabled: this.instanceSettings.videoUploadsEnabled,
      },
      appearance: {
        logoImage: this.instanceSettings.logoImage,
        darkLogoImage: this.instanceSettings.darkLogoImage,
        faviconImage: this.instanceSettings.faviconImage,
        bgImage: this.instanceSettings.bgImage,
        arrowColor: this.instanceSettings.arrowColor,
        arrowTextColor: this.instanceSettings.arrowTextColor,
        arrowHighlightColor: this.instanceSettings.arrowHighlightColor,
        arrowHighlightTextColor: this.instanceSettings.arrowHighlightTextColor,
        colorLinesByScale: this.instanceSettings.colorLinesByScale,
        barChartColor: this.instanceSettings.barChartColor,
        barChartAccentColor: this.instanceSettings.barChartAccentColor,
        darkBarChartColor: this.instanceSettings.darkBarChartColor,
        darkBarChartAccentColor: this.instanceSettings.darkBarChartAccentColor,
      },
      analytics: {
        matomoSiteId: this.instanceSettings.matomoSiteId,
        matomoTrackerUrl: this.instanceSettings.matomoTrackerUrl,
        condicasterApiKey: this.instanceSettings.condicasterApiKey,
      },
    };
    if (!tab) {
      this.instanceSettingsForm.patchValue(value);
    } else if (tab !== 'maps') {
      this.instanceSettingsForm.get(tab).patchValue(value[tab]);
    }
  }

  public saveTab(tab: SettingsTabId) {
    const group = this.instanceSettingsForm.get(tab) as FormGroup | null;
    if (!group) {
      return;
    }
    if (!group.valid) {
      group.markAllAsTouched();
      return;
    }

    this.loadingState.set(LoadingState.LOADING);
    const patch = this.buildPatchForTab(tab);
    const appearance = this.appearanceGroup().getRawValue();
    const preflight$ =
      tab === 'appearance'
        ? this.uploadService.saveFileFocusIfChanged(appearance.bgImage)
        : of(null);

    preflight$
      .pipe(
        switchMap(() =>
          this.instanceSettingsService.patchInstanceSettings(patch),
        ),
      )
      .subscribe({
        next: (instanceSettings) => {
          this.store.dispatch(toastNotification('INSTANCE_SETTINGS_UPDATED'));
          this.instanceSettings = instanceSettings;
          this.setFormValue(tab);
          this.loadingState.set(LoadingState.DEFAULT);
          this.store.dispatch(
            updateInstanceSettings({ settings: instanceSettings }),
          );
        },
        error: (e) => {
          this.loadingState.set(LoadingState.DEFAULT);
          if (e.error?.message == 'MIGRATION_IMPOSSIBLE') {
            this.store.dispatch(
              toastNotification('INSTANCE_SETTINGS_ERROR_MIGRATION_IMPOSSIBLE'),
            );
          } else if (!(e.error?.message in NOTIFICATIONS)) {
            // Errors with an own notification were already shown by the
            // error handler service.
            this.store.dispatch(toastNotification('UNKNOWN_ERROR'));
          }
        },
      });
  }

  private buildPatchForTab(tab: SettingsTabId): InstanceSettingsPatch {
    if (tab === 'general') {
      return InstanceSettings.serializeGeneralPatch(
        this.generalGroup().getRawValue(),
      );
    }
    if (tab === 'storage') {
      return InstanceSettings.serializeStoragePatch(
        this.storageGroup().getRawValue(),
      );
    }
    if (tab === 'appearance') {
      const raw = this.appearanceGroup().getRawValue();
      return InstanceSettings.serializeAppearancePatch(raw);
    }
    if (tab === 'analytics') {
      return InstanceSettings.serializeAnalyticsPatch(
        this.analyticsGroup().getRawValue(),
      );
    }
    return InstanceSettings.serializeMapsPatch(
      serializeMapsFormGroup(this.mapsGroup()),
    );
  }
}
