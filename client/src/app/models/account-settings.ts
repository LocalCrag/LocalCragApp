import { LanguageCode } from '../utility/types/language';
import { ColorScheme } from '../services/core/theme.service';

export class AccountSettings {
  commentReplyMailsEnabled: boolean;
  mentionMailsEnabled: boolean;
  reactionNotificationsEnabled: boolean;
  systemNotificationsEnabled: boolean;
  moderatorTaskNotificationsEnabled: boolean;
  adminMessageNotificationsEnabled: boolean;
  notificationDigestFrequency: 'daily' | 'weekly';
  language: LanguageCode;
  colorScheme: ColorScheme;
  excludeFromRankings: boolean;
  todoListPrivate: boolean;

  public static deserialize(payload: any): AccountSettings {
    const accountSettings = new AccountSettings();
    accountSettings.commentReplyMailsEnabled = payload.commentReplyMailsEnabled;
    accountSettings.mentionMailsEnabled = payload.mentionMailsEnabled ?? true;
    accountSettings.reactionNotificationsEnabled =
      payload.reactionNotificationsEnabled;
    accountSettings.systemNotificationsEnabled =
      payload.systemNotificationsEnabled;
    accountSettings.moderatorTaskNotificationsEnabled =
      payload.moderatorTaskNotificationsEnabled;
    accountSettings.adminMessageNotificationsEnabled =
      payload.adminMessageNotificationsEnabled;
    accountSettings.notificationDigestFrequency =
      payload.notificationDigestFrequency;
    accountSettings.language = payload.language;
    accountSettings.colorScheme = payload.colorScheme ?? 'system';
    accountSettings.excludeFromRankings = payload.excludeFromRankings;
    accountSettings.todoListPrivate = payload.todoListPrivate;
    return accountSettings;
  }

  public static serialize(accountSettings: AccountSettings): any {
    return {
      commentReplyMailsEnabled: accountSettings.commentReplyMailsEnabled,
      mentionMailsEnabled: accountSettings.mentionMailsEnabled,
      reactionNotificationsEnabled:
        accountSettings.reactionNotificationsEnabled,
      systemNotificationsEnabled: accountSettings.systemNotificationsEnabled,
      moderatorTaskNotificationsEnabled:
        accountSettings.moderatorTaskNotificationsEnabled,
      adminMessageNotificationsEnabled:
        accountSettings.adminMessageNotificationsEnabled,
      notificationDigestFrequency: accountSettings.notificationDigestFrequency,
      language: accountSettings.language,
      colorScheme: accountSettings.colorScheme,
      excludeFromRankings: accountSettings.excludeFromRankings,
      todoListPrivate: accountSettings.todoListPrivate,
    };
  }
}
