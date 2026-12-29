import { marker } from '@jsverse/transloco-keys-manager/marker';

/**
 * Possible types of a notification.
 */
export enum NotificationType {
  INFO,
  ERROR,
  WARNING,
  SUCCESS,
}

/**
 * Definition of a notification.
 */
export type NotificationDefinition = {
  type: NotificationType;
  title: string;
  message: string;
  /** Extra class on the toast, used to show a face on topo-point messages. */
  styleClass?: string;
};

/**
 * All available notifications.
 */
export const NOTIFICATIONS = {
  COMMENT_CREATED_SUCCESS: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.COMMENT_CREATED_SUCCESS_TITLE'),
    message: marker('notifications.COMMENT_CREATED_SUCCESS_MESSAGE'),
  },
  COMMENT_UPDATED_SUCCESS: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.COMMENT_UPDATED_SUCCESS_TITLE'),
    message: marker('notifications.COMMENT_UPDATED_SUCCESS_MESSAGE'),
  },
  COMMENT_DELETE_SUCCESS: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.COMMENT_DELETE_SUCCESS_TITLE'),
    message: marker('notifications.COMMENT_DELETE_SUCCESS_MESSAGE'),
  },
  MAP_MARKER_REMOVED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.MAP_MARKER_REMOVED_TITLE'),
    message: marker('notifications.MAP_MARKER_REMOVED_MESSAGE'),
  },
  MAP_MARKER_ADDED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.MAP_MARKER_ADDED_TITLE'),
    message: marker('notifications.MAP_MARKER_ADDED_MESSAGE'),
  },
  GALLERY_IMAGE_CREATED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.GALLERY_IMAGE_CREATED_TITLE'),
    message: marker('notifications.GALLERY_IMAGE_CREATED_MESSAGE'),
  },
  GALLERY_IMAGE_UPDATED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.GALLERY_IMAGE_UPDATED_TITLE'),
    message: marker('notifications.GALLERY_IMAGE_UPDATED_MESSAGE'),
  },
  GALLERY_IMAGE_REMOVED_FROM_GALLERY: {
    type: NotificationType.INFO,
    title: marker('notifications.GALLERY_IMAGE_REMOVED_FROM_GALLERY_TITLE'),
    message: marker('notifications.GALLERY_IMAGE_REMOVED_FROM_GALLERY_MESSAGE'),
  },
  GALLERY_IMAGE_DELETED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.GALLERY_IMAGE_DELETED_TITLE'),
    message: marker('notifications.GALLERY_IMAGE_DELETED_MESSAGE'),
  },
  PROJECT_CLIMBED_MESSAGE_SENT: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.PROJECT_CLIMBED_MESSAGE_SENT_TITLE'),
    message: marker('notifications.PROJECT_CLIMBED_MESSAGE_SENT_MESSAGE'),
  },
  PROJECT_CLIMBED_ALREADY_SUGGESTED: {
    type: NotificationType.ERROR,
    title: marker('notifications.PROJECT_CLIMBED_ALREADY_SUGGESTED_TITLE'),
    message: marker('notifications.PROJECT_CLIMBED_ALREADY_SUGGESTED_MESSAGE'),
  },
  TODO_DELETED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.TODO_DELETED_TITLE'),
    message: marker('notifications.TODO_DELETED_MESSAGE'),
  },
  TODO_PRIORITY_UPDATED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.TODO_PRIORITY_UPDATED_TITLE'),
    message: marker('notifications.TODO_PRIORITY_UPDATED_MESSAGE'),
  },
  TODO_ADD_ERROR: {
    type: NotificationType.ERROR,
    title: marker('notifications.TODO_ADD_ERROR_TITLE'),
    message: marker('notifications.TODO_ADD_ERROR_MESSAGE'),
  },
  TODO_ADDED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.TODO_ADDED_TITLE'),
    message: marker('notifications.TODO_ADDED_MESSAGE'),
  },
  ASCENT_ADDED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.ASCENT_ADDED_TITLE'),
    message: marker('notifications.ASCENT_ADDED_MESSAGE'),
  },
  ASCENT_UPDATED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.ASCENT_UPDATED_TITLE'),
    message: marker('notifications.ASCENT_UPDATED_MESSAGE'),
  },
  ASCENT_DELETED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.ASCENT_DELETED_TITLE'),
    message: marker('notifications.ASCENT_DELETED_MESSAGE'),
  },
  ASCENT_FA_REMOVED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.ASCENT_FA_REMOVED_TITLE'),
    message: marker('notifications.ASCENT_FA_REMOVED_MESSAGE'),
  },
  ARCHIVED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.ARCHIVED_TITLE'),
    message: marker('notifications.ARCHIVED_MESSAGE'),
  },
  UNARCHIVED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.UNARCHIVED_TITLE'),
    message: marker('notifications.UNARCHIVED_MESSAGE'),
  },
  ARCHIVED_ERROR: {
    type: NotificationType.ERROR,
    title: marker('notifications.ARCHIVED_ERROR_TITLE'),
    message: marker('notifications.ARCHIVED_ERROR_MESSAGE'),
  },
  UNARCHIVED_ERROR: {
    type: NotificationType.ERROR,
    title: marker('notifications.UNARCHIVED_ERROR_TITLE'),
    message: marker('notifications.UNARCHIVED_ERROR_MESSAGE'),
  },
  LOGIN_ERROR: {
    type: NotificationType.ERROR,
    title: marker('notifications.LOGIN_ERROR_TITLE'),
    message: marker('notifications.LOGIN_ERROR_MESSAGE'),
  },
  TOTP_NOT_CONFIGURED: {
    type: NotificationType.ERROR,
    title: marker('notifications.TOTP_NOT_CONFIGURED_TITLE'),
    message: marker('notifications.TOTP_NOT_CONFIGURED_MESSAGE'),
  },
  TOO_MANY_REQUESTS: {
    type: NotificationType.ERROR,
    title: marker('notifications.TOO_MANY_REQUESTS_TITLE'),
    message: marker('notifications.TOO_MANY_REQUESTS_MESSAGE'),
  },
  PASSKEY_LOGIN_ERROR: {
    type: NotificationType.ERROR,
    title: marker('notifications.PASSKEY_LOGIN_ERROR_TITLE'),
    message: marker('notifications.PASSKEY_LOGIN_ERROR_MESSAGE'),
  },
  PASSKEY_ADDED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.PASSKEY_ADDED_TITLE'),
    message: marker('notifications.PASSKEY_ADDED_MESSAGE'),
  },
  PASSKEY_REMOVED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.PASSKEY_REMOVED_TITLE'),
    message: marker('notifications.PASSKEY_REMOVED_MESSAGE'),
  },
  PASSKEY_ERROR: {
    type: NotificationType.ERROR,
    title: marker('notifications.PASSKEY_ERROR_TITLE'),
    message: marker('notifications.PASSKEY_ERROR_MESSAGE'),
  },
  PASSKEY_RENAMED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.PASSKEY_RENAMED_TITLE'),
    message: marker('notifications.PASSKEY_RENAMED_MESSAGE'),
  },
  OTHER_SESSIONS_ENDED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.OTHER_SESSIONS_ENDED_TITLE'),
    message: marker('notifications.OTHER_SESSIONS_ENDED_MESSAGE'),
  },
  SESSION_ENDED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.SESSION_ENDED_TITLE'),
    message: marker('notifications.SESSION_ENDED_MESSAGE'),
  },
  PASSWORD_REMOVED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.PASSWORD_REMOVED_TITLE'),
    message: marker('notifications.PASSWORD_REMOVED_MESSAGE'),
  },
  CANNOT_REMOVE_LAST_PASSKEY: {
    type: NotificationType.ERROR,
    title: marker('notifications.CANNOT_REMOVE_LAST_PASSKEY_TITLE'),
    message: marker('notifications.CANNOT_REMOVE_LAST_PASSKEY_MESSAGE'),
  },
  CANNOT_REMOVE_PASSWORD: {
    type: NotificationType.ERROR,
    title: marker('notifications.CANNOT_REMOVE_PASSWORD_TITLE'),
    message: marker('notifications.CANNOT_REMOVE_PASSWORD_MESSAGE'),
  },
  TWO_FACTOR_ENABLED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.TWO_FACTOR_ENABLED_TITLE'),
    message: marker('notifications.TWO_FACTOR_ENABLED_MESSAGE'),
  },
  TWO_FACTOR_DISABLED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.TWO_FACTOR_DISABLED_TITLE'),
    message: marker('notifications.TWO_FACTOR_DISABLED_MESSAGE'),
  },
  AUTHENTICATOR_CLEARED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.AUTHENTICATOR_CLEARED_TITLE'),
    message: marker('notifications.AUTHENTICATOR_CLEARED_MESSAGE'),
  },
  OLD_PASSWORD_INCORRECT: {
    type: NotificationType.ERROR,
    title: marker('notifications.OLD_PASSWORD_INCORRECT_TITLE'),
    message: marker('notifications.OLD_PASSWORD_INCORRECT_MESSAGE'),
  },
  TWO_FACTOR_EMAIL_SENT: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.TWO_FACTOR_EMAIL_SENT_TITLE'),
    message: marker('notifications.TWO_FACTOR_EMAIL_SENT_MESSAGE'),
  },
  TWO_FACTOR_CODE_INVALID: {
    type: NotificationType.ERROR,
    title: marker('notifications.TWO_FACTOR_CODE_INVALID_TITLE'),
    message: marker('notifications.TWO_FACTOR_CODE_INVALID_MESSAGE'),
  },
  TWO_FACTOR_CODE_REQUIRED: {
    type: NotificationType.ERROR,
    title: marker('notifications.TWO_FACTOR_CODE_REQUIRED_TITLE'),
    message: marker('notifications.TWO_FACTOR_CODE_REQUIRED_MESSAGE'),
  },
  TWO_FACTOR_CHALLENGE_INVALID: {
    type: NotificationType.ERROR,
    title: marker('notifications.TWO_FACTOR_CHALLENGE_INVALID_TITLE'),
    message: marker('notifications.TWO_FACTOR_CHALLENGE_INVALID_MESSAGE'),
  },
  TWO_FACTOR_SETUP_CODE_INVALIDATED: {
    type: NotificationType.ERROR,
    title: marker('notifications.TWO_FACTOR_SETUP_CODE_INVALIDATED_TITLE'),
    message: marker('notifications.TWO_FACTOR_SETUP_CODE_INVALIDATED_MESSAGE'),
  },
  USER_PROMOTED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.USER_PROMOTED_TITLE'),
    message: marker('notifications.USER_PROMOTED_MESSAGE'),
  },
  PERMISSIONS_UPDATED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.PERMISSIONS_UPDATED_TITLE'),
    message: marker('notifications.PERMISSIONS_UPDATED_MESSAGE'),
  },
  USER_DELETED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.USER_DELETED_TITLE'),
    message: marker('notifications.USER_DELETED_MESSAGE'),
  },
  CREATE_USER_MAIL_SENT: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.CREATE_USER_MAIL_SENT_TITLE'),
    message: marker('notifications.CREATE_USER_MAIL_SENT_MESSAGE'),
  },
  ACCOUNT_SETTINGS_UPDATED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.ACCOUNT_SETTINGS_UPDATED_TITLE'),
    message: marker('notifications.ACCOUNT_SETTINGS_UPDATED_MESSAGE'),
  },
  INSTANCE_SETTINGS_UPDATED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.INSTANCE_SETTINGS_UPDATED_TITLE'),
    message: marker('notifications.INSTANCE_SETTINGS_UPDATED_MESSAGE'),
  },
  INSTANCE_SETTINGS_ERROR_MIGRATION_IMPOSSIBLE: {
    type: NotificationType.ERROR,
    title: marker(
      'notifications.INSTANCE_SETTINGS_ERROR_MIGRATION_IMPOSSIBLE_TITLE',
    ),
    message: marker(
      'notifications.INSTANCE_SETTINGS_ERROR_MIGRATION_IMPOSSIBLE_MESSAGE',
    ),
  },
  REGION_UPDATED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.REGION_UPDATED_TITLE'),
    message: marker('notifications.REGION_UPDATED_MESSAGE'),
  },
  USER_NOT_ACTIVATED: {
    type: NotificationType.ERROR,
    title: marker('notifications.USER_NOT_ACTIVATED_TITLE'),
    message: marker('notifications.USER_NOT_ACTIVATED_MESSAGE'),
  },
  LOGIN_SUCCESS: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.LOGIN_SUCCESS_TITLE'),
    message: marker('notifications.LOGIN_SUCCESS_MESSAGE'),
  },
  CHANGE_PASSWORD_SUCCESS: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.CHANGE_PASSWORD_SUCCESS_TITLE'),
    message: marker('notifications.CHANGE_PASSWORD_SUCCESS_MESSAGE'),
  },
  FORGOT_PASSWORD_SUCCESS: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.FORGOT_PASSWORD_SUCCESS_TITLE'),
    message: marker('notifications.FORGOT_PASSWORD_SUCCESS_MESSAGE'),
  },
  RESET_PASSWORD_SUCCESS: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.RESET_PASSWORD_SUCCESS_TITLE'),
    message: marker('notifications.RESET_PASSWORD_SUCCESS_MESSAGE'),
  },
  COOKIES_ALLOWED: {
    type: NotificationType.INFO,
    title: marker('notifications.COOKIES_ALLOWED_TITLE'),
    message: marker('notifications.COOKIES_ALLOWED_MESSAGE'),
  },
  LOGOUT_SUCCESS: {
    type: NotificationType.INFO,
    title: marker('notifications.LOGOUT_SUCCESS_TITLE'),
    message: marker('notifications.LOGOUT_SUCCESS_MESSAGE'),
  },
  AUTO_LOGOUT_SUCCESS: {
    type: NotificationType.INFO,
    title: marker('notifications.AUTO_LOGOUT_SUCCESS_TITLE'),
    message: marker('notifications.AUTO_LOGOUT_SUCCESS_MESSAGE'),
  },
  UNKNOWN_AUTHENTICATION_ERROR: {
    type: NotificationType.ERROR,
    title: marker('notifications.UNKNOWN_AUTHENTICATION_ERROR_TITLE'),
    message: marker('notifications.UNKNOWN_AUTHENTICATION_ERROR_MESSAGE'),
  },
  UNKNOWN_ERROR: {
    type: NotificationType.ERROR,
    title: marker('notifications.UNKNOWN_ERROR_TITLE'),
    message: marker('notifications.UNKNOWN_ERROR_MESSAGE'),
  },
  INVALID_IMAGE_TRANSFORM: {
    type: NotificationType.ERROR,
    title: marker('notifications.INVALID_IMAGE_TRANSFORM_TITLE'),
    message: marker('notifications.INVALID_IMAGE_TRANSFORM_MESSAGE'),
  },
  FORBIDDEN: {
    type: NotificationType.ERROR,
    title: marker('notifications.FORBIDDEN_TITLE'),
    message: marker('notifications.FORBIDDEN_MESSAGE'),
  },
  LOG_OUT_TO_USE_THIS_FUNCTION: {
    type: NotificationType.INFO,
    title: marker('notifications.LOG_OUT_TO_USE_THIS_FUNCTION_TITLE'),
    message: marker('notifications.LOG_OUT_TO_USE_THIS_FUNCTION_MESSAGE'),
  },
  CRAG_CREATED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.CRAG_CREATED_TITLE'),
    message: marker('notifications.CRAG_CREATED_MESSAGE'),
  },
  CRAG_UPDATED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.CRAG_UPDATED_TITLE'),
    message: marker('notifications.CRAG_UPDATED_MESSAGE'),
  },
  CRAG_DELETED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.CRAG_DELETED_TITLE'),
    message: marker('notifications.CRAG_DELETED_MESSAGE'),
  },
  CONDICASTER_QUOTA_EXHAUSTED: {
    type: NotificationType.ERROR,
    title: marker('notifications.CONDICASTER_QUOTA_EXHAUSTED_TITLE'),
    message: marker('notifications.CONDICASTER_QUOTA_EXHAUSTED_MESSAGE'),
  },
  CONDICASTER_QUOTA_UNAVAILABLE: {
    type: NotificationType.ERROR,
    title: marker('notifications.CONDICASTER_QUOTA_UNAVAILABLE_TITLE'),
    message: marker('notifications.CONDICASTER_QUOTA_UNAVAILABLE_MESSAGE'),
  },
  CONDICASTER_API_KEY_INVALID: {
    type: NotificationType.ERROR,
    title: marker('notifications.CONDICASTER_API_KEY_INVALID_TITLE'),
    message: marker('notifications.CONDICASTER_API_KEY_INVALID_MESSAGE'),
  },
  CONDICASTER_API_KEY_UNAVAILABLE: {
    type: NotificationType.ERROR,
    title: marker('notifications.CONDICASTER_API_KEY_UNAVAILABLE_TITLE'),
    message: marker('notifications.CONDICASTER_API_KEY_UNAVAILABLE_MESSAGE'),
  },
  SECTOR_CREATED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.SECTOR_CREATED_TITLE'),
    message: marker('notifications.SECTOR_CREATED_MESSAGE'),
  },
  SECTOR_UPDATED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.SECTOR_UPDATED_TITLE'),
    message: marker('notifications.SECTOR_UPDATED_MESSAGE'),
  },
  SECTOR_DELETED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.SECTOR_DELETED_TITLE'),
    message: marker('notifications.SECTOR_DELETED_MESSAGE'),
  },
  AREA_CREATED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.AREA_CREATED_TITLE'),
    message: marker('notifications.AREA_CREATED_MESSAGE'),
  },
  AREA_UPDATED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.AREA_UPDATED_TITLE'),
    message: marker('notifications.AREA_UPDATED_MESSAGE'),
  },
  AREA_DELETED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.AREA_DELETED_TITLE'),
    message: marker('notifications.AREA_DELETED_MESSAGE'),
  },
  LINE_CREATED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.LINE_CREATED_TITLE'),
    message: marker('notifications.LINE_CREATED_MESSAGE'),
  },
  LINE_UPDATED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.LINE_UPDATED_TITLE'),
    message: marker('notifications.LINE_UPDATED_MESSAGE'),
  },
  LINE_DELETED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.LINE_DELETED_TITLE'),
    message: marker('notifications.LINE_DELETED_MESSAGE'),
  },
  POST_CREATED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.POST_CREATED_TITLE'),
    message: marker('notifications.POST_CREATED_MESSAGE'),
  },
  POST_UPDATED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.POST_UPDATED_TITLE'),
    message: marker('notifications.POST_UPDATED_MESSAGE'),
  },
  POST_DELETED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.POST_DELETED_TITLE'),
    message: marker('notifications.POST_DELETED_MESSAGE'),
  },
  TOPO_IMAGE_ADDED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.TOPO_IMAGE_ADDED_TITLE'),
    message: marker('notifications.TOPO_IMAGE_ADDED_MESSAGE'),
  },
  TOPO_IMAGES_ADDED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.TOPO_IMAGES_ADDED_TITLE'),
    message: marker('notifications.TOPO_IMAGES_ADDED_MESSAGE'),
  },
  TOPO_IMAGE_UPDATED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.TOPO_IMAGE_UPDATED_TITLE'),
    message: marker('notifications.TOPO_IMAGE_UPDATED_MESSAGE'),
  },
  TOPO_IMAGE_DELETED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.TOPO_IMAGE_DELETED_TITLE'),
    message: marker('notifications.TOPO_IMAGE_DELETED_MESSAGE'),
  },
  LINE_PATH_DELETED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.LINE_PATH_DELETED_TITLE'),
    message: marker('notifications.LINE_PATH_DELETED_MESSAGE'),
  },
  LINE_PATHS_SAVED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.LINE_PATHS_SAVED_TITLE'),
    message: marker('notifications.LINE_PATHS_SAVED_MESSAGE'),
  },
  LINE_PATH_SINGLE_ANCHOR: {
    type: NotificationType.ERROR,
    title: marker('notifications.LINE_PATH_SINGLE_ANCHOR_TITLE'),
    message: marker('notifications.LINE_PATH_SINGLE_ANCHOR_MESSAGE'),
  },
  LINE_PATH_NOTHING_TO_SAVE: {
    type: NotificationType.INFO,
    title: marker('notifications.LINE_PATH_NOTHING_TO_SAVE_TITLE'),
    message: marker('notifications.LINE_PATH_NOTHING_TO_SAVE_MESSAGE'),
  },
  TABU_HOLD_INCOMPLETE: {
    type: NotificationType.ERROR,
    title: marker('notifications.TABU_HOLD_INCOMPLETE_TITLE'),
    message: marker('notifications.TABU_HOLD_INCOMPLETE_MESSAGE'),
  },
  TABU_HOLD_SELF_INTERSECTING: {
    type: NotificationType.ERROR,
    title: marker('notifications.TABU_HOLD_SELF_INTERSECTING_TITLE'),
    message: marker('notifications.TABU_HOLD_SELF_INTERSECTING_MESSAGE'),
  },
  TOO_MANY_TABU_AREAS: {
    type: NotificationType.ERROR,
    title: marker('notifications.TOO_MANY_TABU_AREAS_TITLE'),
    message: marker('notifications.TOO_MANY_TABU_AREAS_MESSAGE'),
  },
  TOO_MANY_MENTIONS: {
    type: NotificationType.ERROR,
    title: marker('notifications.TOO_MANY_MENTIONS_TITLE'),
    message: marker('notifications.TOO_MANY_MENTIONS_MESSAGE'),
  },
  TABU_AREA_TOO_LARGE: {
    type: NotificationType.ERROR,
    title: marker('notifications.TABU_AREA_TOO_LARGE_TITLE'),
    message: marker('notifications.TABU_AREA_TOO_LARGE_MESSAGE'),
  },
  MENU_PAGE_DELETED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.MENU_PAGE_DELETED_TITLE'),
    message: marker('notifications.MENU_PAGE_DELETED_MESSAGE'),
  },
  MENU_PAGE_UPDATED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.MENU_PAGE_UPDATED_TITLE'),
    message: marker('notifications.MENU_PAGE_UPDATED_MESSAGE'),
  },
  MENU_PAGE_CREATED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.MENU_PAGE_CREATED_TITLE'),
    message: marker('notifications.MENU_PAGE_CREATED_MESSAGE'),
  },
  APP_ALERT_CREATED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.APP_ALERT_CREATED_TITLE'),
    message: marker('notifications.APP_ALERT_CREATED_MESSAGE'),
  },
  APP_ALERT_UPDATED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.APP_ALERT_UPDATED_TITLE'),
    message: marker('notifications.APP_ALERT_UPDATED_MESSAGE'),
  },
  APP_ALERT_DELETED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.APP_ALERT_DELETED_TITLE'),
    message: marker('notifications.APP_ALERT_DELETED_MESSAGE'),
  },
  ADMIN_MESSAGE_CREATED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.ADMIN_MESSAGE_CREATED_TITLE'),
    message: marker('notifications.ADMIN_MESSAGE_CREATED_MESSAGE'),
  },
  ADMIN_MESSAGE_UPDATED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.ADMIN_MESSAGE_UPDATED_TITLE'),
    message: marker('notifications.ADMIN_MESSAGE_UPDATED_MESSAGE'),
  },
  ADMIN_MESSAGE_DELETED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.ADMIN_MESSAGE_DELETED_TITLE'),
    message: marker('notifications.ADMIN_MESSAGE_DELETED_MESSAGE'),
  },
  MODERATOR_TASK_CREATED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.MODERATOR_TASK_CREATED_TITLE'),
    message: marker('notifications.MODERATOR_TASK_CREATED_MESSAGE'),
  },
  MODERATOR_TASK_UPDATED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.MODERATOR_TASK_UPDATED_TITLE'),
    message: marker('notifications.MODERATOR_TASK_UPDATED_MESSAGE'),
  },
  MODERATOR_TASK_DELETED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.MODERATOR_TASK_DELETED_TITLE'),
    message: marker('notifications.MODERATOR_TASK_DELETED_MESSAGE'),
  },
  MODERATOR_TASK_COMPLETED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.MODERATOR_TASK_COMPLETED_TITLE'),
    message: marker('notifications.MODERATOR_TASK_COMPLETED_MESSAGE'),
  },
  MODERATOR_TASK_REOPENED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.MODERATOR_TASK_REOPENED_TITLE'),
    message: marker('notifications.MODERATOR_TASK_REOPENED_MESSAGE'),
  },
  MENU_ITEM_DELETED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.MENU_ITEM_DELETED_TITLE'),
    message: marker('notifications.MENU_ITEM_DELETED_MESSAGE'),
  },
  MENU_ITEM_UPDATED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.MENU_ITEM_UPDATED_TITLE'),
    message: marker('notifications.MENU_ITEM_UPDATED_MESSAGE'),
  },
  MENU_ITEM_CREATED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.MENU_ITEM_CREATED_TITLE'),
    message: marker('notifications.MENU_ITEM_CREATED_MESSAGE'),
  },
  USER_REGISTERED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.USER_REGISTERED_TITLE'),
    message: marker('notifications.USER_REGISTERED_MESSAGE'),
  },
  SCALE_CREATED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.SCALE_CREATED_TITLE'),
    message: marker('notifications.SCALE_CREATED_MESSAGE'),
  },
  SCALE_CREATED_ERROR: {
    type: NotificationType.ERROR,
    title: marker('notifications.SCALE_CREATED_ERROR_TITLE'),
    message: marker('notifications.SCALE_CREATED_ERROR_MESSAGE'),
  },
  SCALE_UPDATED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.SCALE_UPDATED_TITLE'),
    message: marker('notifications.SCALE_UPDATED_MESSAGE'),
  },
  SCALE_UPDATED_ERROR: {
    type: NotificationType.ERROR,
    title: marker('notifications.SCALE_UPDATED_ERROR_TITLE'),
    message: marker('notifications.SCALE_UPDATED_ERROR_MESSAGE'),
  },
  SCALE_DELETED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.SCALE_DELETED_TITLE'),
    message: marker('notifications.SCALE_DELETED_MESSAGE'),
  },
  SCALE_DELETED_ERROR: {
    type: NotificationType.ERROR,
    title: marker('notifications.SCALE_DELETED_ERROR_TITLE'),
    message: marker('notifications.SCALE_DELETED_ERROR_MESSAGE'),
  },
  NOTIFICATIONS_MARK_ALL_READ_SUCCESS: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.NOTIFICATIONS_MARK_ALL_READ_SUCCESS_TITLE'),
    message: marker(
      'notifications.NOTIFICATIONS_MARK_ALL_READ_SUCCESS_MESSAGE',
    ),
  },
  OBJECT_MOVED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.OBJECT_MOVED_TITLE'),
    message: marker('notifications.OBJECT_MOVED_MESSAGE'),
  },
  OBJECT_MOVE_ERROR: {
    type: NotificationType.ERROR,
    title: marker('notifications.OBJECT_MOVE_ERROR_TITLE'),
    message: marker('notifications.OBJECT_MOVE_ERROR_MESSAGE'),
  },
  RULES_READ_THANKS_CRAG: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.RULES_READ_THANKS_TITLE'),
    message: marker('notifications.RULES_READ_THANKS_CRAG_MESSAGE'),
  },
  RULES_READ_THANKS_SECTOR: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.RULES_READ_THANKS_TITLE'),
    message: marker('notifications.RULES_READ_THANKS_SECTOR_MESSAGE'),
  },
  RULES_READ_THANKS_REGION: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.RULES_READ_THANKS_TITLE'),
    message: marker('notifications.RULES_READ_THANKS_REGION_MESSAGE'),
  },
  TOPO_POINTS_GAINED: {
    type: NotificationType.SUCCESS,
    title: marker('notifications.TOPO_POINTS_GAINED_TITLE'),
    message: marker('notifications.TOPO_POINTS_GAINED_MESSAGE'),
    styleClass: 'topo-points-toast topo-points-toast--gain',
  },
  TOPO_POINTS_LOST: {
    type: NotificationType.WARNING,
    title: marker('notifications.TOPO_POINTS_LOST_TITLE'),
    message: marker('notifications.TOPO_POINTS_LOST_MESSAGE'),
    styleClass: 'topo-points-toast topo-points-toast--loss',
  },
  IMAGE_TOO_LARGE: {
    type: NotificationType.ERROR,
    title: marker('notifications.IMAGE_TOO_LARGE_TITLE'),
    message: marker('notifications.IMAGE_TOO_LARGE_MESSAGE'),
  },
  INVALID_FILETYPE_UPLOADED: {
    type: NotificationType.ERROR,
    title: marker('notifications.INVALID_FILETYPE_UPLOADED_TITLE'),
    message: marker('notifications.INVALID_FILETYPE_UPLOADED_MESSAGE'),
  },
  FILESIZE_LIMIT_EXCEEDED: {
    type: NotificationType.ERROR,
    title: marker('notifications.FILESIZE_LIMIT_EXCEEDED_TITLE'),
    message: marker('notifications.FILESIZE_LIMIT_EXCEEDED_MESSAGE'),
  },
  STORAGE_FULL: {
    type: NotificationType.ERROR,
    title: marker('notifications.STORAGE_FULL_TITLE'),
    message: marker('notifications.STORAGE_FULL_MESSAGE'),
  },
  UPLOAD_QUOTA_EXCEEDED: {
    type: NotificationType.ERROR,
    title: marker('notifications.UPLOAD_QUOTA_EXCEEDED_TITLE'),
    message: marker('notifications.UPLOAD_QUOTA_EXCEEDED_MESSAGE'),
  },
  UPLOAD_RATE_LIMITED: {
    type: NotificationType.ERROR,
    title: marker('notifications.UPLOAD_RATE_LIMITED_TITLE'),
    message: marker('notifications.UPLOAD_RATE_LIMITED_MESSAGE'),
  },
  TOO_MANY_FILES_IN_UPLOAD: {
    type: NotificationType.ERROR,
    title: marker('notifications.TOO_MANY_FILES_IN_UPLOAD_TITLE'),
    message: marker('notifications.TOO_MANY_FILES_IN_UPLOAD_MESSAGE'),
  },
  VIDEO_PROCESSING_FAILED: {
    type: NotificationType.ERROR,
    title: marker('notifications.VIDEO_PROCESSING_FAILED_TITLE'),
    message: marker('notifications.VIDEO_PROCESSING_FAILED_MESSAGE'),
  },
} satisfies { [key: string]: NotificationDefinition };

export type NotificationKey = keyof typeof NOTIFICATIONS;

/**
 * Get a notification by key. In contrast to directly accessing the NOTIFICATIONS object, this function
 * will throw an error if the key does not exist.
 * @param key Key of the notification to get.
 */
export const getNotification = (
  key: NotificationKey,
): NotificationDefinition => {
  return NOTIFICATIONS[key];
};
