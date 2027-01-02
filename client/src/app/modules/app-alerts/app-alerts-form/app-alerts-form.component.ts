import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  Component,
  OnInit,
  ViewChild,
  inject,
  signal,
  DestroyRef,
} from '@angular/core';
import { FormDirective } from '../../shared/forms/form.directive';
import {
  AbstractControl,
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { LoadingState } from '../../../enums/loading-state';
import { Store } from '@ngrx/store';
import { ActivatedRoute, Router } from '@angular/router';
import { Title } from '@angular/platform-browser';
import {
  TranslocoDirective,
  TranslocoPipe,
  TranslocoService,
} from '@jsverse/transloco';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { catchError } from 'rxjs/operators';
import { EMPTY, throwError } from 'rxjs';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { AppAlert } from '../../../models/app-alert';
import { AppAlertsService } from '../../../services/crud/app-alerts.service';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { ControlGroupDirective } from '../../shared/forms/control-group.directive';
import { FormControlDirective } from '../../shared/forms/form-control.directive';
import { IfErrorDirective } from '../../shared/forms/if-error.directive';
import { PageTitleService } from '../../../services/core/page-title.service';
import { AppAlertSeverity } from '../../../enums/app-alert-severity';
import { httpUrlValidator } from '../../../utility/validators/http-url.validator';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmSelectImports } from '@spartan-ng/helm/select';
import { HlmDatePickerImports } from '@spartan-ng/helm/date-picker';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmTextarea } from '@spartan-ng/helm/textarea';
import { NgIcon } from '@ng-icons/core';
import { provideIcons } from '@ng-icons/core';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { lucideBan, lucideSave, lucideTrash2 } from '@ng-icons/lucide';
import { LoadingButtonComponent } from '../../shared/components/loading-button/loading-button.component';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

interface SelectItem<T = any> {
  label?: string;
  value?: T;
  [key: string]: any;
}

@Component({
  selector: 'lc-app-alerts-form',
  imports: [
    LoadingButtonComponent,
    ReactiveFormsModule,
    TranslocoDirective,
    TranslocoPipe,
    FormDirective,
    ControlGroupDirective,
    FormControlDirective,
    IfErrorDirective,
    HlmButton,
    ...HlmSelectImports,
    ...HlmDatePickerImports,
    HlmInput,
    HlmTextarea,
    NgIcon,
    LoadErrorComponent,
  ],
  templateUrl: './app-alerts-form.component.html',
  styleUrl: './app-alerts-form.component.scss',
  providers: [provideIcons({ lucideBan, lucideSave, lucideTrash2 })],
})
export class AppAlertsFormComponent implements OnInit {
  private confirmDialog = inject(ConfirmDialogService);
  @ViewChild(FormDirective) formDirective: FormDirective;

  public appAlertForm: FormGroup;
  public loadingState = signal(LoadingState.LOADING);
  public loadingStates = LoadingState;
  public appAlert: AppAlert;
  public editMode = false;
  /** The alert to edit could not be loaded. */
  public readonly loadFailed = signal(false);
  private alertId: string | null = null;
  public severityOptions: SelectItem[];

  private fb = inject(FormBuilder);
  private store = inject(Store);
  private destroyRef = inject(DestroyRef);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private appAlertsService = inject(AppAlertsService);
  private title = inject(Title);
  private translocoService = inject(TranslocoService);
  private pageTitleService = inject(PageTitleService);

  ngOnInit() {
    this.severityOptions = [
      {
        label: this.translocoService.translate(
          marker('appAlerts.appAlertForm.severity.info'),
        ),
        value: AppAlertSeverity.INFO,
      },
      {
        label: this.translocoService.translate(
          marker('appAlerts.appAlertForm.severity.warning'),
        ),
        value: AppAlertSeverity.WARNING,
      },
      {
        label: this.translocoService.translate(
          marker('appAlerts.appAlertForm.severity.danger'),
        ),
        value: AppAlertSeverity.DANGER,
      },
    ];
    this.buildForm();
    this.alertId = this.route.snapshot.paramMap.get('alert-id');
    if (this.alertId) {
      this.store
        .select(selectInstanceName)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((instanceName) => {
          this.title.setTitle(
            `${this.translocoService.translate(marker('editAppAlertFormBrowserTitle'))} - ${instanceName}`,
          );
        });
      this.editMode = true;
      this.setPageTitle();
      this.appAlertForm.disable();
      this.loadAppAlert();
    } else {
      this.setPageTitle();
      this.store
        .select(selectInstanceName)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((instanceName) => {
          this.title.setTitle(
            `${this.translocoService.translate(marker('appAlertFormBrowserTitle'))} - ${instanceName}`,
          );
        });
      const now = new Date();
      const nextWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
      this.appAlertForm.patchValue({
        severity: AppAlertSeverity.INFO,
        startsDate: toDateOnly(now),
        startsTime: formatTime(now),
        endsDate: toDateOnly(nextWeek),
        endsTime: formatTime(now),
      });
      this.loadingState.set(LoadingState.DEFAULT);
    }
  }

  /** Loads the alert to edit. Also called to try again after a failed load. */
  loadAppAlert(): void {
    this.loadFailed.set(false);
    this.appAlertsService
      .getAlert(this.alertId)
      .pipe(
        catchError((e) => {
          if (e.status === 404) {
            this.router.navigate(['/not-found']);
            return EMPTY;
          }
          this.loadFailed.set(true);
          // An ended session is handled by the login flow, it is not an
          // error to report.
          return e.status === 401 ? EMPTY : throwError(() => e);
        }),
      )
      .subscribe((appAlert) => {
        this.appAlert = appAlert;
        this.setFormValue();
        this.loadingState.set(LoadingState.DEFAULT);
      });
  }

  private setPageTitle(): void {
    this.pageTitleService.setTitle(
      this.translocoService.translate(
        this.editMode
          ? marker('appAlerts.appAlertForm.editAppAlertTitle')
          : marker('appAlerts.appAlertForm.createAppAlertTitle'),
      ),
    );
  }

  private buildForm() {
    this.appAlertForm = this.fb.group(
      {
        message: [null, [Validators.required, Validators.maxLength(500)]],
        severity: [AppAlertSeverity.INFO, [Validators.required]],
        readMoreUrl: [null, [Validators.maxLength(500), httpUrlValidator()]],
        startsDate: [null, [Validators.required]],
        startsTime: ['', [Validators.required, timeValidator]],
        endsDate: [null, [Validators.required]],
        endsTime: ['', [Validators.required, timeValidator]],
      },
      { validators: [periodValidator] },
    );
  }

  private setFormValue() {
    this.appAlertForm.enable();
    this.appAlertForm.patchValue({
      message: this.appAlert.message,
      severity: this.appAlert.severity,
      readMoreUrl: this.appAlert.readMoreUrl,
      startsDate: toDateOnly(this.appAlert.startsAt),
      startsTime: formatTime(this.appAlert.startsAt),
      endsDate: toDateOnly(this.appAlert.endsAt),
      endsTime: formatTime(this.appAlert.endsAt),
    });
  }

  cancel() {
    this.router.navigate(['/app-alerts']);
  }

  public saveAppAlert() {
    if (this.appAlertForm.valid) {
      this.loadingState.set(LoadingState.LOADING);
      const appAlert = new AppAlert();
      appAlert.message = this.appAlertForm.get('message').value;
      appAlert.severity = this.appAlertForm.get('severity').value;
      appAlert.readMoreUrl =
        this.appAlertForm.get('readMoreUrl').value?.trim() || null;
      appAlert.startsAt = combineDateAndTime(
        this.appAlertForm.get('startsDate').value,
        this.appAlertForm.get('startsTime').value,
      );
      appAlert.endsAt = combineDateAndTime(
        this.appAlertForm.get('endsDate').value,
        this.appAlertForm.get('endsTime').value,
      );
      if (this.appAlert) {
        appAlert.id = this.appAlert.id;
        this.appAlertsService.updateAlert(appAlert).subscribe({
          next: () => {
            this.store.dispatch(toastNotification('APP_ALERT_UPDATED'));
            this.router.navigate(['/app-alerts']);
            this.loadingState.set(LoadingState.DEFAULT);
          },
          error: () => this.loadingState.set(LoadingState.DEFAULT),
        });
      } else {
        this.appAlertsService.createAlert(appAlert).subscribe({
          next: () => {
            this.store.dispatch(toastNotification('APP_ALERT_CREATED'));
            this.router.navigate(['/app-alerts']);
            this.loadingState.set(LoadingState.DEFAULT);
          },
          error: () => this.loadingState.set(LoadingState.DEFAULT),
        });
      }
    } else {
      this.formDirective.markAsTouched();
    }
  }

  confirmDeleteAppAlert(_event: Event) {
    this.confirmDialog.open({
      message: this.translocoService.translate(
        marker('appAlerts.askReallyWantToDeleteAppAlert'),
      ),
      acceptLabel: this.translocoService.translate(
        marker('appAlerts.yesDelete'),
      ),
      rejectLabel: this.translocoService.translate(
        marker('appAlerts.noDontDelete'),
      ),
      destructive: true,
      accept: () => {
        this.deleteAppAlert();
      },
    });
  }

  readonly severityLabel = (value: string | null): string =>
    value
      ? this.translocoService.translate(
          `appAlerts.appAlertForm.severity.${value}`,
        )
      : '';

  readonly formatDay = (date: Date): string =>
    `${String(date.getDate()).padStart(2, '0')}.${String(date.getMonth() + 1).padStart(2, '0')}.${date.getFullYear()}`;

  readonly parseDay = (value: string): Date | null => parseDayValue(value);

  readonly dateOnly = (date: Date): Date => toDateOnly(date);

  public deleteAppAlert() {
    this.appAlertsService.deleteAlert(this.appAlert).subscribe(() => {
      this.store.dispatch(toastNotification('APP_ALERT_DELETED'));
      this.router.navigate(['/app-alerts']);
      this.loadingState.set(LoadingState.DEFAULT);
    });
  }
}

const TIME_PATTERN = /^([01]?\d|2[0-3]):([0-5]\d)$/;

function timeValidator(control: AbstractControl): ValidationErrors | null {
  const value = `${control.value ?? ''}`.trim();
  if (!value) {
    return null;
  }
  return TIME_PATTERN.test(value) ? null : { invalidTime: true };
}

/**
 * An alert is shown from its start to its end, so the end has to be later.
 * Incomplete or invalid dates and times are left to the control validators.
 */
function periodValidator(group: AbstractControl): ValidationErrors | null {
  const { startsDate, startsTime, endsDate, endsTime } = group.value;
  if (
    !(startsDate instanceof Date) ||
    !(endsDate instanceof Date) ||
    !TIME_PATTERN.test(`${startsTime ?? ''}`.trim()) ||
    !TIME_PATTERN.test(`${endsTime ?? ''}`.trim())
  ) {
    return null;
  }
  return combineDateAndTime(endsDate, endsTime) >
    combineDateAndTime(startsDate, startsTime)
    ? null
    : { endBeforeStart: true };
}

function formatTime(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function toDateOnly(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function parseDayValue(value: string): Date | null {
  const match = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(value.trim());
  if (!match) {
    return null;
  }
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

function combineDateAndTime(date: Date, time: string): Date {
  const match = TIME_PATTERN.exec(time.trim());
  const hours = Number(match?.[1] ?? 0);
  const minutes = Number(match?.[2] ?? 0);
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    hours,
    minutes,
    0,
    0,
  );
}
