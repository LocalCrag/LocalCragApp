import {
  Component,
  ErrorHandler,
  inject,
  OnInit,
  ViewChild,
  signal,
} from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmSwitch } from '@spartan-ng/helm/switch';
import { FormControlDirective } from '../../shared/forms/form-control.directive';
import { ControlGroupDirective } from '../../shared/forms/control-group.directive';
import { TranslocoDirective } from '@jsverse/transloco';
import { FormDirective } from '../../shared/forms/form.directive';
import { LoadingState } from '../../../enums/loading-state';
import { AccountService } from '../../../services/crud/account.service';
import { AccountSettings } from '../../../models/account-settings';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { Store } from '@ngrx/store';
import { LanguageSelectComponent } from '../../shared/forms/controls/language-select/language-select.component';
import { HasPermissionDirective } from '../../shared/directives/has-permission.directive';
import { updateAccountSettings } from '../../../ngrx/actions/auth.actions';
import { selectCurrentUser } from '../../../ngrx/selectors/auth.selectors';
import { take } from 'rxjs/operators';
import { User } from '../../../models/user';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

/** Fragment targeted by notification digest mail footer links. */
export const NOTIFICATION_MAIL_SETTINGS_FRAGMENT = 'notification-mails';

@Component({
  selector: 'lc-account-settings-form',
  imports: [
    HlmSwitch,
    ReactiveFormsModule,
    FormControlDirective,
    ControlGroupDirective,
    TranslocoDirective,
    FormDirective,
    HlmButton,
    HlmInput,
    LanguageSelectComponent,
    HasPermissionDirective,
    LoadErrorComponent,
  ],
  templateUrl: './account-settings-form.component.html',
  styleUrl: './account-settings-form.component.scss',
})
export class AccountSettingsFormComponent implements OnInit {
  @ViewChild(FormDirective) formDirective: FormDirective;

  public accountSettingsForm: FormGroup;
  public accountSettings: AccountSettings;
  public loadingState = signal(LoadingState.INITIAL_LOADING);
  /** True after the settings could not be loaded, until they are asked for again. */
  public readonly loadFailed = signal(false);
  protected readonly loadingStates = LoadingState;

  private accountService = inject(AccountService);
  private fb = inject(FormBuilder);
  private store = inject(Store);
  private route = inject(ActivatedRoute);
  private errorHandler = inject(ErrorHandler);

  private buildForm() {
    this.accountSettingsForm = this.fb.group({
      commentReplyMailsEnabled: [null],
      mentionMailsEnabled: [null],
      reactionNotificationsEnabled: [null],
      systemNotificationsEnabled: [null],
      moderatorTaskNotificationsEnabled: [null],
      adminMessageNotificationsEnabled: [null],
      notificationDigestFrequency: [null],
      language: [null],
      colorScheme: [null],
      excludeFromRankings: [null],
      todoListPrivate: [null],
    });
  }

  ngOnInit() {
    this.buildForm();
    this.accountSettingsForm.disable();
    this.loadAccountSettings();
  }

  /** Loads the settings. Also called to try again after a failed load. */
  public loadAccountSettings() {
    this.loadFailed.set(false);
    this.accountService.getAccountSettings().subscribe({
      next: (accountSettings) => {
        this.accountSettings = accountSettings;
        this.setFormValue();
        this.loadingState.set(LoadingState.DEFAULT);
        this.scrollToNotificationMailSettings();
      },
      error: (e) => {
        this.loadFailed.set(true);
        // An ended session is dealt with by the auth state.
        if (e?.status !== 401) {
          this.errorHandler.handleError(e);
        }
      },
    });
  }

  private setFormValue() {
    this.accountSettingsForm.enable();
    this.accountSettingsForm.patchValue({
      commentReplyMailsEnabled: this.accountSettings.commentReplyMailsEnabled,
      mentionMailsEnabled: this.accountSettings.mentionMailsEnabled,
      reactionNotificationsEnabled:
        this.accountSettings.reactionNotificationsEnabled,
      systemNotificationsEnabled:
        this.accountSettings.systemNotificationsEnabled,
      moderatorTaskNotificationsEnabled:
        this.accountSettings.moderatorTaskNotificationsEnabled,
      adminMessageNotificationsEnabled:
        this.accountSettings.adminMessageNotificationsEnabled,
      notificationDigestFrequency:
        this.accountSettings.notificationDigestFrequency,
      language: this.accountSettings.language,
      colorScheme: this.accountSettings.colorScheme,
      excludeFromRankings: this.accountSettings.excludeFromRankings,
      todoListPrivate: this.accountSettings.todoListPrivate,
    });
  }

  public saveAccountSettings() {
    if (this.accountSettingsForm.valid) {
      this.loadingState.set(LoadingState.LOADING);
      const accountSettings = new AccountSettings();
      accountSettings.commentReplyMailsEnabled = this.accountSettingsForm.get(
        'commentReplyMailsEnabled',
      ).value;
      accountSettings.mentionMailsEnabled = this.accountSettingsForm.get(
        'mentionMailsEnabled',
      ).value;
      accountSettings.reactionNotificationsEnabled =
        this.accountSettingsForm.get('reactionNotificationsEnabled').value;
      accountSettings.systemNotificationsEnabled = this.accountSettingsForm.get(
        'systemNotificationsEnabled',
      ).value;
      accountSettings.moderatorTaskNotificationsEnabled =
        this.accountSettingsForm.get('moderatorTaskNotificationsEnabled').value;
      accountSettings.adminMessageNotificationsEnabled =
        this.accountSettingsForm.get('adminMessageNotificationsEnabled').value;
      accountSettings.notificationDigestFrequency =
        this.accountSettingsForm.get('notificationDigestFrequency').value;
      accountSettings.language = this.accountSettingsForm.get('language').value;
      accountSettings.colorScheme =
        this.accountSettingsForm.get('colorScheme').value;
      accountSettings.excludeFromRankings = this.accountSettingsForm.get(
        'excludeFromRankings',
      ).value;
      accountSettings.todoListPrivate =
        this.accountSettingsForm.get('todoListPrivate').value;
      this.accountService.updateAccountSettings(accountSettings).subscribe({
        next: () => {
          this.store
            .select(selectCurrentUser)
            .pipe(take(1))
            .subscribe((user) => {
              if (user) {
                const updatedUser = Object.assign(new User(), user, {
                  accountLanguage: accountSettings.language,
                  accountColorScheme: accountSettings.colorScheme,
                });
                this.store.dispatch(
                  updateAccountSettings({ user: updatedUser }),
                );
              }
            });
          this.store.dispatch(toastNotification('ACCOUNT_SETTINGS_UPDATED'));
          this.loadingState.set(LoadingState.DEFAULT);
        },
        error: () => this.loadingState.set(LoadingState.DEFAULT),
      });
    } else {
      this.formDirective.markAsTouched();
    }
  }

  private scrollToNotificationMailSettings() {
    if (this.route.snapshot.fragment !== NOTIFICATION_MAIL_SETTINGS_FRAGMENT) {
      return;
    }
    setTimeout(() => {
      document
        .getElementById(NOTIFICATION_MAIL_SETTINGS_FRAGMENT)
        ?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
          inline: 'nearest',
        });
    });
  }
}
