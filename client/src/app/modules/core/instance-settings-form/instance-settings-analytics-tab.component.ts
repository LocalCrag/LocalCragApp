import { Component, Input } from '@angular/core';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCircleHelp, lucideSave } from '@ng-icons/lucide';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import { ControlGroupDirective } from '../../shared/forms/control-group.directive';
import { FormControlDirective } from '../../shared/forms/form-control.directive';
import { IfErrorDirective } from '../../shared/forms/if-error.directive';

@Component({
  selector: 'lc-instance-settings-analytics-tab',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TranslocoDirective,
    TranslocoPipe,
    NgIcon,
    HlmButton,
    HlmInput,
    HlmTooltip,
    ControlGroupDirective,
    FormControlDirective,
    IfErrorDirective,
  ],
  templateUrl: './instance-settings-analytics-tab.component.html',
  providers: [provideIcons({ lucideCircleHelp, lucideSave })],
  styleUrl: './instance-settings-analytics-tab.component.scss',
})
export class InstanceSettingsAnalyticsTabComponent {
  @Input({ required: true }) group!: FormGroup;
  @Input({ required: true }) save!: () => void;
  @Input() loading = false;
  @Input() showQuotaLink = false;
}
