import {
  Component,
  forwardRef,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { TRANSLOCO_SCOPE, TranslocoDirective } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideCalendar,
  lucidePencil,
  lucidePlus,
  lucideTrash,
} from '@ng-icons/lucide';
import { HlmButton } from '@spartan-ng/helm/button';
import {
  ClosureSchedule,
  ClosureScheduleType,
} from '../../../../models/closure-schedule';
import { ScheduledClosureConfigDialogComponent } from './scheduled-closure-config-dialog.component';
import { ControlGroupDirective } from '../../forms/control-group.directive';
import { formatScheduleSummary } from '../../utils/scheduled-closure-form';

@Component({
  selector: 'lc-scheduled-closure-form',
  imports: [
    TranslocoDirective,
    NgIcon,
    HlmButton,
    ScheduledClosureConfigDialogComponent,
    ControlGroupDirective,
  ],
  templateUrl: './scheduled-closure-form.component.html',
  styleUrl: './scheduled-closure-form.component.scss',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => ScheduledClosureFormComponent),
      multi: true,
    },
    { provide: TRANSLOCO_SCOPE, useValue: 'closableForm' },
    provideIcons({ lucideCalendar, lucidePencil, lucidePlus, lucideTrash }),
  ],
  encapsulation: ViewEncapsulation.None,
})
export class ScheduledClosureFormComponent implements ControlValueAccessor {
  readonly schedules = signal<ClosureSchedule[]>([]);
  readonly isDisabled = signal(false);

  writeValue(value: ClosureSchedule[] | null): void {
    this.schedules.set(value ?? []);
  }

  registerOnChange(fn: (value: ClosureSchedule[]) => void): void {
    this.propagateChange = fn;
  }

  registerOnTouched(_fn: () => void): void {}

  setDisabledState(isDisabled: boolean): void {
    this.isDisabled.set(isDisabled);
  }

  propagateChange = (_: ClosureSchedule[]) => {};

  onChange(): void {
    this.propagateChange(this.schedules());
  }

  addSchedule(schedule: ClosureSchedule): void {
    this.schedules.update((list) => [...list, schedule]);
    this.onChange();
  }

  removeSchedule(schedule: ClosureSchedule): void {
    this.schedules.update((list) => list.filter((item) => item !== schedule));
    this.onChange();
  }

  /** t(closableForm.closableForm.permanentScheduleTitle, closableForm.closableForm.fixedScheduleTitle, closableForm.closableForm.annualScheduleTitle) */
  scheduleTitleKey(scheduleType: ClosureScheduleType): string {
    switch (scheduleType) {
      case ClosureScheduleType.PERMANENT:
        return 'permanentScheduleTitle';
      case ClosureScheduleType.FIXED:
        return 'fixedScheduleTitle';
      default:
        return 'annualScheduleTitle';
    }
  }

  scheduleSummary(schedule: ClosureSchedule): string {
    return formatScheduleSummary(schedule);
  }
}
