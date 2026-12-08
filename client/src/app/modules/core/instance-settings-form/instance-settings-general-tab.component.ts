import {
  Component,
  DestroyRef,
  Input,
  OnInit,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  TranslocoDirective,
  TranslocoPipe,
  TranslocoService,
} from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideSave } from '@ng-icons/lucide';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmSelectImports } from '@spartan-ng/helm/select';
import { HelpTipComponent } from '../../shared/components/help-tip/help-tip.component';
import { selectItemLabel } from '../select-item-label';
import { FaDefaultFormat } from '../../../enums/fa-default-format';
import { LandingPage } from '../../../enums/landing-page';
import { StartingPosition } from '../../../enums/starting-position';
import { getInstanceTimezoneOptions } from '../../../utility/constants/instance-timezones';
import { OutdoorModeDirective } from '../../shared/directives/outdoor-mode.directive';
import { ControlGroupDirective } from '../../shared/forms/control-group.directive';
import { FormControlDirective } from '../../shared/forms/form-control.directive';
import { IfErrorDirective } from '../../shared/forms/if-error.directive';
import { LanguageSelectComponent } from '../../shared/forms/controls/language-select/language-select.component';
import { MenuPagesService } from '../../../services/crud/menu-pages.service';
import { RANKING_PAST_WEEKS_ALL } from '../../../models/instance-settings';

@Component({
  selector: 'lc-instance-settings-general-tab',
  imports: [
    ReactiveFormsModule,
    TranslocoDirective,
    TranslocoPipe,
    NgIcon,
    HlmButton,
    HlmInput,
    HlmSelectImports,
    HelpTipComponent,
    ControlGroupDirective,
    FormControlDirective,
    IfErrorDirective,
    LanguageSelectComponent,
    OutdoorModeDirective,
  ],
  templateUrl: './instance-settings-general-tab.component.html',
  providers: [provideIcons({ lucideSave })],
  styleUrl: './instance-settings-general-tab.component.scss',
})
export class InstanceSettingsGeneralTabComponent implements OnInit {
  protected readonly selectItemLabel = selectItemLabel;
  @Input({ required: true }) group!: FormGroup;
  @Input({ required: true }) save!: () => void;
  @Input() loading = false;

  public faDefaultFormats = FaDefaultFormat;
  public landingPages = LandingPage;
  public landingPageOptions: { label: string; value: LandingPage }[] = [];
  public readonly menuPageOptions = signal<{ label: string; value: string }[]>(
    [],
  );
  public readonly menuPagesLoaded = signal(false);
  public startingPositionsOptions: {
    label: string;
    value: StartingPosition;
  }[] = [];
  public rankingPastWeeksOptions: { label: string; value: number }[] = [];
  public timezoneOptions = getInstanceTimezoneOptions();

  private translocoService = inject(TranslocoService);
  private menuPagesService = inject(MenuPagesService);
  private destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    const startingPositions = [
      StartingPosition.STAND,
      StartingPosition.SIT,
      StartingPosition.CROUCH,
      StartingPosition.LAYDOWN,
      StartingPosition.FRENCH,
      StartingPosition.CANDLE,
    ];
    this.startingPositionsOptions = startingPositions.map((sp) => ({
      label: this.translocoService.translate(sp),
      value: sp,
    }));
    this.landingPageOptions = [
      ...[
        LandingPage.NEWS,
        LandingPage.TOPO,
        LandingPage.ASCENTS,
        LandingPage.RANKING,
        LandingPage.GALLERY,
        LandingPage.HISTORY,
      ].map((page) => ({
        label: this.translocoService.translate(`menu.${page.toLowerCase()}`),
        value: page,
      })),
      {
        label: this.translocoService.translate(
          'instanceSettings.instanceSettingsForm.landingPageMenuPage',
        ),
        value: LandingPage.MENU_PAGE,
      },
    ];
    this.group
      .get('landingPage')
      ?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((value) => this.syncLandingPageSlug(value));
    this.syncLandingPageSlug(this.group.get('landingPage')?.value);
    this.menuPagesService
      .getMenuPages()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((pages) => {
        this.menuPageOptions.set(
          pages.map((page) => ({
            label: page.title,
            value: page.slug,
          })),
        );
        this.menuPagesLoaded.set(true);
      });
    this.rankingPastWeeksOptions = [
      {
        label: this.translocoService.translate(
          'instanceSettings.instanceSettingsForm.rankingPastWeeksAll',
        ),
        value: RANKING_PAST_WEEKS_ALL,
      },
      ...Array.from({ length: 20 }, (_, i) => i + 1).map((w) => ({
        label:
          w === 1
            ? this.translocoService.translate(
                'instanceSettings.instanceSettingsForm.rankingPastWeeksWeek',
              )
            : this.translocoService.translate(
                'instanceSettings.instanceSettingsForm.rankingPastWeeksWeeks',
                { weeks: w },
              ),
        value: w,
      })),
    ];
  }

  private syncLandingPageSlug(value: LandingPage | null): void {
    const slugControl = this.group.get('landingPageSlug');
    if (!slugControl) {
      return;
    }
    if (value === LandingPage.MENU_PAGE) {
      slugControl.setValidators([Validators.required]);
    } else {
      slugControl.clearValidators();
      if (slugControl.value) {
        slugControl.setValue(null);
      }
    }
    slugControl.updateValueAndValidity();
  }
}
