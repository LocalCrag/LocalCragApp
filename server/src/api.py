from flask import Blueprint

from resources.account_resources import (
    DeleteOwnUser,
    EndOtherSessions,
    EndSession,
    GetAccountSettings,
    GetRulesReadStatus,
    GetSessions,
    MarkAppAlertDismissed,
    MarkRulesRead,
    UpdateAccountSettings,
)
from resources.admin_message_resources import (
    CreateAdminMessage,
    DeleteAdminMessage,
    GetAdminMessage,
    GetAdminMessages,
    UpdateAdminMessage,
)
from resources.app_alert_resources import (
    CreateAppAlert,
    DeleteAppAlert,
    GetAllAppAlerts,
    GetAppAlert,
    GetAppAlerts,
    UpdateAppAlert,
)
from resources.archive_resources import SetArchived
from resources.area_resources import (
    CreateArea,
    DeleteArea,
    FindAreasByName,
    GetArea,
    GetAreaGrades,
    GetAreas,
    MoveArea,
    UpdateArea,
    UpdateAreaOrder,
)
from resources.ascent_resources import (
    ClearAscentFa,
    CreateAscent,
    DeleteAscent,
    GetAscents,
    GetTicks,
    UpdateAscent,
    UpdateAscentVideos,
)
from resources.auth_resources import (
    ActivateAccount,
    ActivationDetails,
    CurrentUser,
    ForgotPassword,
    ResendActivation,
    ResetPassword,
    SessionCheck,
    UserLogin,
    UserLogout,
)
from resources.batch_editor_resources import BatchCreateLines
from resources.closure_state_resources import (
    GetAreaClosureState,
    GetCragClosureState,
    GetLineClosureState,
    GetSectorClosureState,
)
from resources.comment_resources import (
    CreateComment,
    DeleteComment,
    GetComments,
    UpdateComment,
)
from resources.condicaster_resources import (
    GetCondicasterConditions,
    GetCondicasterQuota,
    SearchCondicasterCrags,
)
from resources.crag_resources import (
    CreateCrag,
    DeleteCrag,
    FindCragsByName,
    GetCrag,
    GetCragGrades,
    GetCrags,
    GetCragSeason,
    UpdateCrag,
    UpdateCragOrder,
)
from resources.file_resources import TransformFile, UpdateFile
from resources.gallery_resources import (
    CreateGalleryImage,
    DeleteGalleryImage,
    GetGalleryImages,
    UpdateGalleryImage,
)
from resources.health_resources import Health
from resources.history_resources import GetHistory
from resources.instance_settings_resources import (
    GetInstanceSettings,
    GetStorageUsage,
    GetTrackerScriptSource,
    UpdateInstanceSettings,
)
from resources.line_path_resources import (
    DeleteLinePath,
    SyncLinePaths,
    UpdateLinePathOrder,
    UpdateLinePathOrderForLine,
)
from resources.line_resources import (
    AddLineVideo,
    CreateLine,
    DeleteLine,
    FindLinesByName,
    GetLine,
    GetLines,
    GetLinesForLineEditor,
    LineVideoDetail,
    MoveLine,
    UpdateLine,
)
from resources.map_resources import GetMarkers
from resources.mention_resources import GetMention
from resources.menu_item_resources import (
    CreateMenuItem,
    DeleteMenuItem,
    GetCragMenuStructure,
    GetMenuItem,
    GetMenuItems,
    UpdateMenuItem,
    UpdateMenuItemBottomOrder,
    UpdateMenuItemTopOrder,
)
from resources.menu_page_resources import (
    CreateMenuPage,
    DeleteMenuPage,
    GetMenuPage,
    GetMenuPages,
    UpdateMenuPage,
)
from resources.moderator_task_resources import (
    CreateModeratorTask,
    DeleteModeratorTask,
    GetModeratorTask,
    GetModeratorTasks,
    ToggleModeratorTaskComplete,
    UpdateModeratorTask,
)
from resources.notification_resources import (
    DismissAllNotifications,
    DismissNotification,
    GetNotification,
    GetNotifications,
    GetNotificationsCount,
)
from resources.passkey_resources import (
    DeletePasskey,
    GetPasskeys,
    PasskeyLoginOptions,
    PasskeyLoginVerify,
    PasskeyRegisterOptions,
    PasskeyRegisterVerify,
    PasskeySignupOptions,
    PasskeySignupVerify,
    RemovePassword,
)
from resources.post_resources import (
    CreatePost,
    DeletePost,
    GetPost,
    GetPosts,
    UpdatePost,
)
from resources.ranking_resources import GetRanking
from resources.rating_controversy_resources import (
    DismissRatingControversy,
    GetRatingControversies,
    ResetRatingControversyDismissals,
)
from resources.reaction_resources import CreateReaction, DeleteReaction, UpdateReaction
from resources.region_resources import GetRegion, GetRegionGrades, UpdateRegion
from resources.release_note_resources import GetReleaseNoteBundle
from resources.rock_explorer_resources import (
    CloneRockExplorerFeature,
    DeleteRockExplorerFeature,
    GetRockExplorerFeature,
    GetRockExplorerFeaturesGeoJSON,
    RockExplorerFeatures,
    SearchRockExplorerFeatureCreators,
    UpdateRockExplorerFeature,
)
from resources.scale_resources import (
    CreateScale,
    DeleteScale,
    GetScale,
    GetScales,
    SetDefaultScale,
    UpdateScale,
)
from resources.search_resources import (
    CreateRecentSearch,
    GetRecentSearches,
    Search,
    SearchQueryConverter,
)
from resources.sector_resources import (
    CreateSector,
    DeleteSector,
    FindSectorsByName,
    GetSector,
    GetSectorGrades,
    GetSectors,
    MoveSector,
    UpdateSector,
    UpdateSectorOrder,
)
from resources.statistics_resources import (
    GetCompletion,
    GetInstanceStatistics,
    GetTopoStatistics,
)
from resources.suggestion_resources import (
    GetSuggestions,
    PublishLine,
    PublishTopoImage,
    RejectLine,
    RejectTopoImage,
    UpdateSuggestionPermission,
)
from resources.todo_resources import (
    CreateTodo,
    DeleteTodo,
    GetIsTodo,
    GetTodos,
    UpdateTodoPriority,
)
from resources.topo_image_resources import (
    AddTopoImage,
    DeleteTopoImage,
    GetTopoImage,
    GetTopoImages,
    MoveTopoImage,
    UpdateTopoImage,
    UpdateTopoImageOrder,
)
from resources.topo_quality_resources import (
    GetTopoPointsHistory,
    GetTopoQuality,
    GetTopoQualityDetail,
    GetTopoQualityHistory,
    GetTopoQualityRanking,
    RestartTopoQuality,
)
from resources.two_factor_resources import (
    EmailTwoFactor,
    EmailTwoFactorConfirm,
    LoginTwoFactor,
    LoginTwoFactorEmail,
    StepUpEmailCode,
    TotpConfirm,
    TotpTwoFactor,
)
from resources.upload_resources import UploadFile
from resources.user_resources import (
    CancelEmailChange,
    ChangeEmail,
    ChangePassword,
    ClearUserAuthenticator,
    DeleteUser,
    GetModerators,
    GetUser,
    GetUserGrades,
    GetUsers,
    GetUserStatistics,
    PromoteUser,
    RegisterUser,
    ResendUserCreateMail,
    UpdateAccount,
)
from resources.util_resources import SentryTest
from util.flask_environment import is_development_mode


def _register_dev_routes(app):
    from resources.dev_resources import (
        TriggerClosureMaterialization,
        TriggerNotificationDigestMails,
    )

    dev_bp = Blueprint("dev", __name__)
    dev_bp.add_url_rule(
        "/notification-digest-mails",
        view_func=TriggerNotificationDigestMails.as_view("trigger_notification_digest_mails"),
        methods=["POST"],
    )
    dev_bp.add_url_rule(
        "/apply-closure-schedules",
        view_func=TriggerClosureMaterialization.as_view("trigger_closure_materialization"),
        methods=["POST"],
    )
    app.register_blueprint(dev_bp, url_prefix="/api/dev")


def configure_api(app):
    """
    Sets up all routes of the app by using flask blueprints.
    :param app: App to attach the routes to.
    """
    # Utils API
    health_bp = Blueprint("utils", __name__)
    health_bp.add_url_rule("/sentry-test", view_func=SentryTest.as_view("sentry_test"))
    app.register_blueprint(health_bp, url_prefix="/api/utils")

    # Health API
    health_bp = Blueprint("health", __name__)
    health_bp.add_url_rule("", view_func=Health.as_view("health"))
    app.register_blueprint(health_bp, url_prefix="/api/health")

    # Instance settings API
    instance_settings_bp = Blueprint("instance-settings", __name__)
    instance_settings_bp.add_url_rule("", view_func=GetInstanceSettings.as_view("get_instance_settings"))
    instance_settings_bp.add_url_rule("", view_func=UpdateInstanceSettings.as_view("update_instance_settings"))
    instance_settings_bp.add_url_rule("/storage", view_func=GetStorageUsage.as_view("get_storage_usage"))
    instance_settings_bp.add_url_rule(
        "/tracker-script-source", view_func=GetTrackerScriptSource.as_view("get_tracker_script_source")
    )
    app.register_blueprint(instance_settings_bp, url_prefix="/api/instance-settings")

    # Upload API
    upload_bp = Blueprint("upload", __name__)
    upload_bp.add_url_rule("", view_func=UploadFile.as_view("upload_files"))
    app.register_blueprint(upload_bp, url_prefix="/api/upload")

    file_bp = Blueprint("files", __name__)
    file_bp.add_url_rule("/<uuid:file_id>", view_func=UpdateFile.as_view("update_file"))
    file_bp.add_url_rule("/<uuid:file_id>/transform", view_func=TransformFile.as_view("transform_file"))
    app.register_blueprint(file_bp, url_prefix="/api/files")

    # Statistics API
    statistics_bp = Blueprint("statistics", __name__)
    statistics_bp.add_url_rule("completion", view_func=GetCompletion.as_view("get_completion"))
    statistics_bp.add_url_rule("instance", view_func=GetInstanceStatistics.as_view("get_instance_statistics"))
    statistics_bp.add_url_rule(
        "topo/<string:object_type>",
        view_func=GetTopoStatistics.as_view("get_topo_statistics"),
    )
    statistics_bp.add_url_rule(
        "topo/<string:object_type>/<string:slug>",
        view_func=GetTopoStatistics.as_view("get_topo_statistics_scoped"),
    )
    app.register_blueprint(statistics_bp, url_prefix="/api/statistics")

    topo_quality_bp = Blueprint("topo-quality", __name__)
    topo_quality_bp.add_url_rule("", view_func=GetTopoQuality.as_view("get_topo_quality"))
    topo_quality_bp.add_url_rule("ranking", view_func=GetTopoQualityRanking.as_view("get_topo_quality_ranking"))
    topo_quality_bp.add_url_rule("history", view_func=GetTopoQualityHistory.as_view("get_topo_quality_history"))
    topo_quality_bp.add_url_rule("points-history", view_func=GetTopoPointsHistory.as_view("get_topo_points_history"))
    topo_quality_bp.add_url_rule("restart", view_func=RestartTopoQuality.as_view("restart_topo_quality"))
    topo_quality_bp.add_url_rule("region", view_func=GetTopoQualityDetail.as_view("get_topo_quality_region"))
    topo_quality_bp.add_url_rule(
        "crags/<string:crag_slug>",
        view_func=GetTopoQualityDetail.as_view("get_topo_quality_crag"),
    )
    topo_quality_bp.add_url_rule(
        "crags/<string:crag_slug>/sectors/<string:sector_slug>",
        view_func=GetTopoQualityDetail.as_view("get_topo_quality_sector"),
    )
    topo_quality_bp.add_url_rule(
        "crags/<string:crag_slug>/sectors/<string:sector_slug>/areas/<string:area_slug>",
        view_func=GetTopoQualityDetail.as_view("get_topo_quality_area"),
    )
    app.register_blueprint(topo_quality_bp, url_prefix="/api/topo-quality")

    rating_controversies_bp = Blueprint("rating-controversies", __name__)
    rating_controversies_bp.add_url_rule(
        "",
        view_func=GetRatingControversies.as_view("get_rating_controversies"),
    )
    rating_controversies_bp.add_url_rule(
        "reset",
        view_func=ResetRatingControversyDismissals.as_view("reset_rating_controversies"),
    )
    rating_controversies_bp.add_url_rule(
        "<uuid:line_id>",
        view_func=DismissRatingControversy.as_view("dismiss_rating_controversy"),
    )
    app.register_blueprint(rating_controversies_bp, url_prefix="/api/rating-controversies")

    # Search API
    search_bp = Blueprint("search", __name__)
    # Not "string": a query may contain slashes ("6a/6b"), which are decoded before routing.
    app.url_map.converters["search_query"] = SearchQueryConverter
    search_bp.add_url_rule("/<search_query:query>", view_func=Search.as_view("search"))
    app.register_blueprint(search_bp, url_prefix="/api/search")

    mentions_bp = Blueprint("mentions", __name__)
    mentions_bp.add_url_rule(
        "/<string:mention_type>/<uuid:mention_id>",
        view_func=GetMention.as_view("get_mention"),
    )
    app.register_blueprint(mentions_bp, url_prefix="/api/mentions")

    # History API
    history_bp = Blueprint("history", __name__)
    history_bp.add_url_rule("", view_func=GetHistory.as_view("history"))
    app.register_blueprint(history_bp, url_prefix="/api/history")

    # To-do API
    todo_bp = Blueprint("todos", __name__)
    todo_bp.add_url_rule("", view_func=GetTodos.as_view("get_todos"))
    todo_bp.add_url_rule("", view_func=CreateTodo.as_view("create_todo"))
    todo_bp.add_url_rule("/<uuid:todo_id>", view_func=DeleteTodo.as_view("delete_todo"))
    todo_bp.add_url_rule(
        "/<uuid:todo_id>/update-priority", view_func=UpdateTodoPriority.as_view("update_todo_priority")
    )
    app.register_blueprint(todo_bp, url_prefix="/api/todos")

    # Moderator tasks API
    moderator_tasks_bp = Blueprint("moderator-tasks", __name__)
    moderator_tasks_bp.add_url_rule("", view_func=GetModeratorTasks.as_view("get_moderator_tasks"))
    moderator_tasks_bp.add_url_rule("", view_func=CreateModeratorTask.as_view("create_moderator_task"))
    moderator_tasks_bp.add_url_rule("/<uuid:task_id>", view_func=GetModeratorTask.as_view("get_moderator_task"))
    moderator_tasks_bp.add_url_rule("/<uuid:task_id>", view_func=UpdateModeratorTask.as_view("update_moderator_task"))
    moderator_tasks_bp.add_url_rule("/<uuid:task_id>", view_func=DeleteModeratorTask.as_view("delete_moderator_task"))
    moderator_tasks_bp.add_url_rule(
        "/<uuid:task_id>/toggle-complete",
        view_func=ToggleModeratorTaskComplete.as_view("toggle_moderator_task_complete"),
    )
    app.register_blueprint(moderator_tasks_bp, url_prefix="/api/moderator-tasks")

    # Auth API
    auth_bp = Blueprint("auth", __name__)
    auth_bp.add_url_rule("/login", view_func=UserLogin.as_view("login_api"))
    auth_bp.add_url_rule("/logout", view_func=UserLogout.as_view("logout_api"))
    auth_bp.add_url_rule("/me", view_func=CurrentUser.as_view("current_user_api"))
    # Called by the proxies before they buffer an upload (client/nginx.conf, helm middleware.yaml).
    auth_bp.add_url_rule("/session-check", view_func=SessionCheck.as_view("session_check"))
    auth_bp.add_url_rule("/forgot-password", view_func=ForgotPassword.as_view("forgot_password_api"))
    auth_bp.add_url_rule("/resend-activation", view_func=ResendActivation.as_view("resend_activation_api"))
    auth_bp.add_url_rule("/reset-password", view_func=ResetPassword.as_view("reset_password_api"))
    auth_bp.add_url_rule("/activate-account", view_func=ActivateAccount.as_view("activate_account_api"))
    auth_bp.add_url_rule("/activate-account/details", view_func=ActivationDetails.as_view("activation_details_api"))
    auth_bp.add_url_rule("/change-password", view_func=ChangePassword.as_view("change_password"))
    auth_bp.add_url_rule(
        "/passkeys/register/options",
        view_func=PasskeyRegisterOptions.as_view("passkey_register_options"),
    )
    auth_bp.add_url_rule(
        "/passkeys/register/verify",
        view_func=PasskeyRegisterVerify.as_view("passkey_register_verify"),
    )
    auth_bp.add_url_rule("/passkeys", view_func=GetPasskeys.as_view("get_passkeys"))
    auth_bp.add_url_rule("/passkeys/<uuid:passkey_id>", view_func=DeletePasskey.as_view("delete_passkey"))
    auth_bp.add_url_rule(
        "/passkeys/signup/options",
        view_func=PasskeySignupOptions.as_view("passkey_signup_options"),
    )
    auth_bp.add_url_rule(
        "/passkeys/signup/verify",
        view_func=PasskeySignupVerify.as_view("passkey_signup_verify"),
    )
    auth_bp.add_url_rule(
        "/passkeys/login/options",
        view_func=PasskeyLoginOptions.as_view("passkey_login_options"),
    )
    auth_bp.add_url_rule(
        "/passkeys/login/verify",
        view_func=PasskeyLoginVerify.as_view("passkey_login_verify"),
    )
    auth_bp.add_url_rule("/login/two-factor", view_func=LoginTwoFactor.as_view("login_two_factor"))
    auth_bp.add_url_rule("/login/two-factor/email", view_func=LoginTwoFactorEmail.as_view("login_two_factor_email"))
    app.register_blueprint(auth_bp, url_prefix="/api")

    # User API
    user_bp = Blueprint("users", __name__)
    user_bp.add_url_rule("", view_func=GetUsers.as_view("get_user_list"))
    user_bp.add_url_rule("/moderators", view_func=GetModerators.as_view("get_moderators"))
    user_bp.add_url_rule("", view_func=RegisterUser.as_view("register_user"))
    user_bp.add_url_rule("/<uuid:user_id>", view_func=DeleteUser.as_view("delete_user"))
    user_bp.add_url_rule("/<string:user_slug>", view_func=GetUser.as_view("get_user"))
    user_bp.add_url_rule("/<uuid:user_id>/promote", view_func=PromoteUser.as_view("promote_user"))
    user_bp.add_url_rule(
        "/<uuid:user_id>/authenticator",
        view_func=ClearUserAuthenticator.as_view("clear_user_authenticator"),
    )
    user_bp.add_url_rule(
        "/<uuid:user_id>/suggestion-permission",
        view_func=UpdateSuggestionPermission.as_view("update_suggestion_permission"),
    )
    user_bp.add_url_rule(
        "/<uuid:user_id>/resend-user-create-mail", view_func=ResendUserCreateMail.as_view("resend_user_create_mail")
    )
    user_bp.add_url_rule("/<string:user_slug>/grades", view_func=GetUserGrades.as_view("get_user_grades"))
    user_bp.add_url_rule("/<string:user_slug>/statistics", view_func=GetUserStatistics.as_view("get_user_statistics"))
    app.register_blueprint(user_bp, url_prefix="/api/users")

    # Account API
    account_bp = Blueprint("account", __name__)
    account_bp.add_url_rule("", view_func=UpdateAccount.as_view("update_account"))
    account_bp.add_url_rule("/change-email/cancel", view_func=CancelEmailChange.as_view("cancel_email_change"))
    account_bp.add_url_rule("/change-email", view_func=ChangeEmail.as_view("change_email"))
    account_bp.add_url_rule("/password", view_func=RemovePassword.as_view("remove_password"))
    account_bp.add_url_rule("/two-factor/totp", view_func=TotpTwoFactor.as_view("totp_two_factor"))
    account_bp.add_url_rule("/two-factor/totp/confirm", view_func=TotpConfirm.as_view("totp_confirm"))
    account_bp.add_url_rule("/two-factor/email", view_func=EmailTwoFactor.as_view("email_two_factor"))
    account_bp.add_url_rule("/two-factor/step-up/email", view_func=StepUpEmailCode.as_view("step_up_email_code"))
    account_bp.add_url_rule(
        "/two-factor/email/confirm",
        view_func=EmailTwoFactorConfirm.as_view("email_two_factor_confirm"),
    )
    account_bp.add_url_rule("/delete-own-user", view_func=DeleteOwnUser.as_view("delete_own_user"))
    account_bp.add_url_rule("/sessions/end-others", view_func=EndOtherSessions.as_view("end_other_sessions"))
    account_bp.add_url_rule("/sessions", view_func=GetSessions.as_view("get_sessions"))
    account_bp.add_url_rule("/sessions/<string:session_id>", view_func=EndSession.as_view("end_session"))
    account_bp.add_url_rule("/settings", view_func=GetAccountSettings.as_view("get_account_settings"))
    account_bp.add_url_rule("/settings", view_func=UpdateAccountSettings.as_view("update_account_settings"))
    account_bp.add_url_rule("/recent-searches", view_func=GetRecentSearches.as_view("get_recent_searches"))
    account_bp.add_url_rule("/recent-searches", view_func=CreateRecentSearch.as_view("create_recent_search"))
    account_bp.add_url_rule("/rules-read-status", view_func=GetRulesReadStatus.as_view("get_rules_read_status"))
    account_bp.add_url_rule("/rules-read-status", view_func=MarkRulesRead.as_view("mark_rules_read"))
    account_bp.add_url_rule(
        "/app-alert-dismissals",
        view_func=MarkAppAlertDismissed.as_view("mark_app_alert_dismissed"),
    )
    account_bp.add_url_rule(
        "/release-notes/<uuid:bundle_id>",
        view_func=GetReleaseNoteBundle.as_view("get_release_note_bundle"),
    )
    account_bp.add_url_rule("/notifications", view_func=GetNotifications.as_view("get_notifications"))
    account_bp.add_url_rule("/notifications/count", view_func=GetNotificationsCount.as_view("get_notifications_count"))
    account_bp.add_url_rule(
        "/notifications/<uuid:notification_id>",
        view_func=GetNotification.as_view("get_notification"),
    )
    account_bp.add_url_rule(
        "/notifications/<uuid:notification_id>/dismiss",
        view_func=DismissNotification.as_view("dismiss_notification"),
    )
    account_bp.add_url_rule(
        "/notifications/dismiss-all",
        view_func=DismissAllNotifications.as_view("dismiss_all_notifications"),
    )
    app.register_blueprint(account_bp, url_prefix="/api/account")

    # Gallery API
    gallery_bp = Blueprint("gallery", __name__)
    gallery_bp.add_url_rule("", view_func=GetGalleryImages.as_view("get_gallery_images"))
    gallery_bp.add_url_rule("", view_func=CreateGalleryImage.as_view("create_gallery_image"))
    gallery_bp.add_url_rule("/<uuid:image_id>", view_func=DeleteGalleryImage.as_view("delete_gallery_image"))
    gallery_bp.add_url_rule("/<uuid:image_id>", view_func=UpdateGalleryImage.as_view("update_gallery_image"))
    app.register_blueprint(gallery_bp, url_prefix="/api/gallery")

    # Line API
    line_bp = Blueprint("lines", __name__)
    line_bp.add_url_rule("", view_func=GetLines.as_view("get_lines"))
    line_bp.add_url_rule("/find-by-name", view_func=FindLinesByName.as_view("find_lines_by_name"))
    line_bp.add_url_rule(
        "/for-line-editor/<string:area_slug>", view_func=GetLinesForLineEditor.as_view("get_lines_for_line_editor")
    )
    line_bp.add_url_rule("/<string:line_slug>", view_func=GetLine.as_view("get_line_details"))
    line_bp.add_url_rule("/<string:line_slug>", view_func=UpdateLine.as_view("update_line"))
    line_bp.add_url_rule("/<string:line_slug>/videos", view_func=AddLineVideo.as_view("add_line_video"))
    line_bp.add_url_rule(
        "/<string:line_slug>/videos/<string:video_id>",
        view_func=LineVideoDetail.as_view("line_video_detail"),
    )
    line_bp.add_url_rule("/<string:line_slug>", view_func=DeleteLine.as_view("delete_line"))
    line_bp.add_url_rule("/<string:line_slug>/move", view_func=MoveLine.as_view("move_line"))
    line_bp.add_url_rule("/<string:line_slug>/publish", view_func=PublishLine.as_view("publish_line"))
    line_bp.add_url_rule("/<string:line_slug>/reject", view_func=RejectLine.as_view("reject_line"))
    line_bp.add_url_rule(
        "/<string:line_slug>/closure-state", view_func=GetLineClosureState.as_view("get_line_closure_state")
    )
    line_bp.add_url_rule(
        "/<string:line_slug>/line-paths/update-order",
        view_func=UpdateLinePathOrderForLine.as_view("update_line_path_order_for_line"),
    )
    app.register_blueprint(line_bp, url_prefix="/api/lines")

    # Ascent API
    ascent_bp = Blueprint("ascents", __name__)
    ascent_bp.add_url_rule("", view_func=CreateAscent.as_view("create_ascent"))
    ascent_bp.add_url_rule("", view_func=GetAscents.as_view("get_ascents"))
    ascent_bp.add_url_rule(
        "/<uuid:ascent_id>/clear-fa",
        view_func=ClearAscentFa.as_view("clear_ascent_fa"),
        methods=["POST"],
    )
    ascent_bp.add_url_rule("/<uuid:ascent_id>", view_func=DeleteAscent.as_view("delete_ascent"))
    ascent_bp.add_url_rule("/<uuid:ascent_id>", view_func=UpdateAscent.as_view("update_ascent"))
    ascent_bp.add_url_rule("/<uuid:ascent_id>/videos", view_func=UpdateAscentVideos.as_view("update_ascent_videos"))
    app.register_blueprint(ascent_bp, url_prefix="/api/ascents")

    # Ranking API
    ranking_bp = Blueprint("ranking", __name__)
    ranking_bp.add_url_rule("", view_func=GetRanking.as_view("get_ranking"))
    app.register_blueprint(ranking_bp, url_prefix="/api/ranking")

    # Ticks API
    tick_bp = Blueprint("ticks", __name__)
    tick_bp.add_url_rule("", view_func=GetTicks.as_view("get_ticks"))
    app.register_blueprint(tick_bp, url_prefix="/api/ticks")

    # IsTodo API
    is_todo_bp = Blueprint("is-todo", __name__)
    is_todo_bp.add_url_rule("", view_func=GetIsTodo.as_view("get_is_todo"))
    app.register_blueprint(is_todo_bp, url_prefix="/api/is-todo")

    # Maps API
    maps_bp = Blueprint("maps", __name__)
    maps_bp.add_url_rule("/markers", view_func=GetMarkers.as_view("get_markers"))
    app.register_blueprint(maps_bp, url_prefix="/api/maps")

    # CondiCaster API
    condicaster_bp = Blueprint("condicaster", __name__)
    condicaster_bp.add_url_rule(
        "/conditions/<string:level>/<string:slug>",
        view_func=GetCondicasterConditions.as_view("get_condicaster_conditions"),
    )
    condicaster_bp.add_url_rule("/crags", view_func=SearchCondicasterCrags.as_view("search_condicaster_crags"))
    condicaster_bp.add_url_rule("/quota", view_func=GetCondicasterQuota.as_view("get_condicaster_quota"))
    app.register_blueprint(condicaster_bp, url_prefix="/api/condicaster")

    # Area API
    area_bp = Blueprint("areas", __name__)
    area_bp.add_url_rule("/find-by-name", view_func=FindAreasByName.as_view("find_areas_by_name"))
    area_bp.add_url_rule("/<string:area_slug>", view_func=GetArea.as_view("get_area_details"))
    area_bp.add_url_rule("/<string:area_slug>", view_func=UpdateArea.as_view("update_area"))
    area_bp.add_url_rule("/<string:area_slug>", view_func=DeleteArea.as_view("delete_area"))
    area_bp.add_url_rule("/<string:area_slug>/move", view_func=MoveArea.as_view("move_area"))
    area_bp.add_url_rule(
        "/<string:area_slug>/closure-state", view_func=GetAreaClosureState.as_view("get_area_closure_state")
    )
    area_bp.add_url_rule("/<string:area_slug>/grades", view_func=GetAreaGrades.as_view("get_area_grades"))
    area_bp.add_url_rule("/<string:area_slug>/lines", view_func=CreateLine.as_view("create_line"))
    area_bp.add_url_rule("/<string:area_slug>/topo-images", view_func=GetTopoImages.as_view("get_topo_images"))
    area_bp.add_url_rule("/<string:area_slug>/topo-images", view_func=AddTopoImage.as_view("add_topo_image"))
    area_bp.add_url_rule(
        "/<string:area_slug>/topo-images/update-order",
        view_func=UpdateTopoImageOrder.as_view("update_topo_image_order"),
    )
    area_bp.add_url_rule("/<string:area_slug>/batch-create", view_func=BatchCreateLines.as_view("batch_create_lines"))
    app.register_blueprint(area_bp, url_prefix="/api/areas")

    # Topo image API
    topo_image_bp = Blueprint("topo-images", __name__)
    topo_image_bp.add_url_rule("/<uuid:image_id>", view_func=DeleteTopoImage.as_view("delete_topo_image"))
    topo_image_bp.add_url_rule("/<uuid:image_id>", view_func=GetTopoImage.as_view("get_topo_image"))
    topo_image_bp.add_url_rule("/<uuid:image_id>", view_func=UpdateTopoImage.as_view("update_topo_image"))
    topo_image_bp.add_url_rule("/<uuid:image_id>/move", view_func=MoveTopoImage.as_view("move_topo_image"))
    topo_image_bp.add_url_rule("/<uuid:image_id>/publish", view_func=PublishTopoImage.as_view("publish_topo_image"))
    topo_image_bp.add_url_rule("/<uuid:image_id>/reject", view_func=RejectTopoImage.as_view("reject_topo_image"))
    topo_image_bp.add_url_rule("/<uuid:image_id>/line-paths", view_func=SyncLinePaths.as_view("sync_line_paths"))
    topo_image_bp.add_url_rule(
        "/<uuid:image_id>/line-paths/update-order", view_func=UpdateLinePathOrder.as_view("update_line_path_order")
    )
    app.register_blueprint(topo_image_bp, url_prefix="/api/topo-images")

    # Line path API
    line_path_bp = Blueprint("line-paths", __name__)
    line_path_bp.add_url_rule("/<uuid:line_path_id>", view_func=DeleteLinePath.as_view("delete_line_path"))
    app.register_blueprint(line_path_bp, url_prefix="/api/line-paths")

    suggestion_bp = Blueprint("suggestions", __name__)
    suggestion_bp.add_url_rule("", view_func=GetSuggestions.as_view("get_suggestions"))
    app.register_blueprint(suggestion_bp, url_prefix="/api/suggestions")

    # Sector API
    sector_bp = Blueprint("sectors", __name__)
    sector_bp.add_url_rule("/find-by-name", view_func=FindSectorsByName.as_view("find_sectors_by_name"))
    sector_bp.add_url_rule("/<string:sector_slug>", view_func=GetSector.as_view("get_sector_details"))
    sector_bp.add_url_rule("/<string:sector_slug>", view_func=UpdateSector.as_view("update_sector"))
    sector_bp.add_url_rule("/<string:sector_slug>", view_func=DeleteSector.as_view("delete_sector"))
    sector_bp.add_url_rule("/<string:sector_slug>/move", view_func=MoveSector.as_view("move_sector"))
    sector_bp.add_url_rule(
        "/<string:sector_slug>/closure-state",
        view_func=GetSectorClosureState.as_view("get_sector_closure_state"),
    )
    sector_bp.add_url_rule("/<string:sector_slug>/grades", view_func=GetSectorGrades.as_view("get_sector_grades"))
    sector_bp.add_url_rule("/<string:sector_slug>/areas", view_func=GetAreas.as_view("get_areas"))
    sector_bp.add_url_rule("/<string:sector_slug>/areas", view_func=CreateArea.as_view("create_area"))
    sector_bp.add_url_rule(
        "/<string:sector_slug>/areas/update-order", view_func=UpdateAreaOrder.as_view("update_area_order")
    )
    app.register_blueprint(sector_bp, url_prefix="/api/sectors")

    # Crag API
    crag_bp = Blueprint("crags", __name__)
    crag_bp.add_url_rule("", view_func=GetCrags.as_view("get_crags"))
    crag_bp.add_url_rule("", view_func=CreateCrag.as_view("create_crag"))
    crag_bp.add_url_rule("/update-order", view_func=UpdateCragOrder.as_view("update_crag_order"))
    crag_bp.add_url_rule("/find-by-name", view_func=FindCragsByName.as_view("find_crags_by_name"))
    crag_bp.add_url_rule("/<string:crag_slug>", view_func=GetCrag.as_view("get_crag_details"))
    crag_bp.add_url_rule("/<string:crag_slug>", view_func=UpdateCrag.as_view("update_crag"))
    crag_bp.add_url_rule("/<string:crag_slug>", view_func=DeleteCrag.as_view("delete_crag"))
    crag_bp.add_url_rule(
        "/<string:crag_slug>/closure-state", view_func=GetCragClosureState.as_view("get_crag_closure_state")
    )
    crag_bp.add_url_rule("/<string:crag_slug>/grades", view_func=GetCragGrades.as_view("get_crag_grades"))
    crag_bp.add_url_rule("/<string:crag_slug>/sectors", view_func=GetSectors.as_view("get_sectors"))
    crag_bp.add_url_rule("/<string:crag_slug>/sectors", view_func=CreateSector.as_view("create_sector"))
    crag_bp.add_url_rule("/<string:crag_slug>/season", view_func=GetCragSeason.as_view("crag_season"))
    crag_bp.add_url_rule(
        "/<string:crag_slug>/sectors/update-order", view_func=UpdateSectorOrder.as_view("update_sector_order")
    )
    app.register_blueprint(crag_bp, url_prefix="/api/crags")

    # Region API
    region_bp = Blueprint("region", __name__)
    region_bp.add_url_rule("", view_func=GetRegion.as_view("get_region_details"))
    region_bp.add_url_rule("", view_func=UpdateRegion.as_view("update_region"))
    region_bp.add_url_rule("/grades", view_func=GetRegionGrades.as_view("get_region_grades"))
    app.register_blueprint(region_bp, url_prefix="/api/region")

    # Post API
    post_bp = Blueprint("posts", __name__)
    post_bp.add_url_rule("", view_func=GetPosts.as_view("get_posts"))
    post_bp.add_url_rule("", view_func=CreatePost.as_view("create_post"))
    post_bp.add_url_rule("/<string:post_slug>", view_func=GetPost.as_view("get_post"))
    post_bp.add_url_rule("/<string:post_slug>", view_func=DeletePost.as_view("delete_post"))
    post_bp.add_url_rule("/<string:post_slug>", view_func=UpdatePost.as_view("update_post"))
    app.register_blueprint(post_bp, url_prefix="/api/posts")

    # Menu pages API
    menu_page_bp = Blueprint("menu-pages", __name__)
    menu_page_bp.add_url_rule("", view_func=GetMenuPages.as_view("get_menu_pages"))
    menu_page_bp.add_url_rule("", view_func=CreateMenuPage.as_view("create_menu_page"))
    menu_page_bp.add_url_rule("/<string:menu_page_slug>", view_func=GetMenuPage.as_view("get_menu_page"))
    menu_page_bp.add_url_rule("/<string:menu_page_slug>", view_func=DeleteMenuPage.as_view("delete_menu_page"))
    menu_page_bp.add_url_rule("/<string:menu_page_slug>", view_func=UpdateMenuPage.as_view("update_menu_page"))
    app.register_blueprint(menu_page_bp, url_prefix="/api/menu-pages")

    # App alerts API
    app_alert_bp = Blueprint("app-alerts", __name__)
    app_alert_bp.add_url_rule("", view_func=GetAppAlerts.as_view("get_app_alerts"))
    app_alert_bp.add_url_rule("/manage", view_func=GetAllAppAlerts.as_view("get_all_app_alerts"))
    app_alert_bp.add_url_rule("", view_func=CreateAppAlert.as_view("create_app_alert"))
    app_alert_bp.add_url_rule("/<uuid:alert_id>", view_func=GetAppAlert.as_view("get_app_alert"))
    app_alert_bp.add_url_rule("/<uuid:alert_id>", view_func=UpdateAppAlert.as_view("update_app_alert"))
    app_alert_bp.add_url_rule("/<uuid:alert_id>", view_func=DeleteAppAlert.as_view("delete_app_alert"))
    app.register_blueprint(app_alert_bp, url_prefix="/api/app-alerts")

    # Admin messages API (broadcast inbox notifications)
    admin_message_bp = Blueprint("admin-messages", __name__)
    admin_message_bp.add_url_rule("", view_func=GetAdminMessages.as_view("get_admin_messages"))
    admin_message_bp.add_url_rule("", view_func=CreateAdminMessage.as_view("create_admin_message"))
    admin_message_bp.add_url_rule("/<uuid:message_id>", view_func=GetAdminMessage.as_view("get_admin_message"))
    admin_message_bp.add_url_rule("/<uuid:message_id>", view_func=UpdateAdminMessage.as_view("update_admin_message"))
    admin_message_bp.add_url_rule("/<uuid:message_id>", view_func=DeleteAdminMessage.as_view("delete_admin_message"))
    app.register_blueprint(admin_message_bp, url_prefix="/api/admin-messages")

    # Menu items API
    menu_item_bp = Blueprint("menu-items", __name__)
    menu_item_bp.add_url_rule("", view_func=GetMenuItems.as_view("get_manu_items"))
    menu_item_bp.add_url_rule("", view_func=CreateMenuItem.as_view("create_menu_item"))
    menu_item_bp.add_url_rule("/<uuid:menu_item_id>", view_func=GetMenuItem.as_view("get_menu_item"))
    menu_item_bp.add_url_rule("/<uuid:menu_item_id>", view_func=DeleteMenuItem.as_view("delete_menu_item"))
    menu_item_bp.add_url_rule("/<uuid:menu_item_id>", view_func=UpdateMenuItem.as_view("update_menu_item"))
    menu_item_bp.add_url_rule(
        "/update-order-top", view_func=UpdateMenuItemTopOrder.as_view("update_menu_item_top_order")
    )
    menu_item_bp.add_url_rule(
        "/update-order-bottom", view_func=UpdateMenuItemBottomOrder.as_view("update_menu_item_bottom_order")
    )
    menu_item_bp.add_url_rule("/crag-menu-structure", view_func=GetCragMenuStructure.as_view("get_crag_menu_structure"))
    app.register_blueprint(menu_item_bp, url_prefix="/api/menu-items")

    # Archive API
    archive_bp = Blueprint("archive", __name__)
    archive_bp.add_url_rule("", view_func=SetArchived.as_view("set_archived"))
    app.register_blueprint(archive_bp, url_prefix="/api/archive")

    # Scale API
    scale_bp = Blueprint("scales", __name__)
    scale_bp.add_url_rule("", view_func=GetScales.as_view("get_scales"))
    scale_bp.add_url_rule(
        "/<string:line_type>/<string:name>/default", view_func=SetDefaultScale.as_view("set_default_scale")
    )
    scale_bp.add_url_rule("/<string:line_type>/<string:name>", view_func=GetScale.as_view("get_scale"))
    scale_bp.add_url_rule("", view_func=CreateScale.as_view("create_scale"))
    scale_bp.add_url_rule("/<string:line_type>/<string:name>", view_func=UpdateScale.as_view("update_scale"))
    scale_bp.add_url_rule("/<string:line_type>/<string:name>", view_func=DeleteScale.as_view("delete_scale"))
    app.register_blueprint(scale_bp, url_prefix="/api/scales")

    # Comments API
    comments_bp = Blueprint("comments", __name__)
    comments_bp.add_url_rule("", view_func=GetComments.as_view("get_comments"))
    comments_bp.add_url_rule("", view_func=CreateComment.as_view("create_comment"))
    comments_bp.add_url_rule("/<uuid:comment_id>", view_func=UpdateComment.as_view("update_comment"))
    comments_bp.add_url_rule("/<uuid:comment_id>", view_func=DeleteComment.as_view("delete_comment"))
    app.register_blueprint(comments_bp, url_prefix="/api/comments")

    # Reactions API (generic)
    reactions_bp = Blueprint("reactions", __name__)
    reactions_bp.add_url_rule(
        "/<string:target_type>/<uuid:target_id>", view_func=CreateReaction.as_view("create_reaction")
    )
    reactions_bp.add_url_rule(
        "/<string:target_type>/<uuid:target_id>", view_func=UpdateReaction.as_view("update_reaction")
    )
    reactions_bp.add_url_rule(
        "/<string:target_type>/<uuid:target_id>", view_func=DeleteReaction.as_view("delete_reaction")
    )
    app.register_blueprint(reactions_bp, url_prefix="/api/reactions")

    # Rock Explorer API (members only)
    rock_explorer_bp = Blueprint("rock-explorer", __name__)
    rock_explorer_bp.add_url_rule(
        "/features.geojson", view_func=GetRockExplorerFeaturesGeoJSON.as_view("get_rock_explorer_features_geojson")
    )
    rock_explorer_bp.add_url_rule("/features", view_func=RockExplorerFeatures.as_view("get_rock_explorer_features"))
    rock_explorer_bp.add_url_rule(
        "/features/<uuid:feature_id>", view_func=GetRockExplorerFeature.as_view("get_rock_explorer_feature")
    )
    rock_explorer_bp.add_url_rule(
        "/features/<uuid:feature_id>", view_func=UpdateRockExplorerFeature.as_view("update_rock_explorer_feature")
    )
    rock_explorer_bp.add_url_rule(
        "/features/<uuid:feature_id>", view_func=DeleteRockExplorerFeature.as_view("delete_rock_explorer_feature")
    )
    rock_explorer_bp.add_url_rule(
        "/features/<uuid:feature_id>/clone",
        view_func=CloneRockExplorerFeature.as_view("clone_rock_explorer_feature"),
        methods=["POST"],
    )
    rock_explorer_bp.add_url_rule(
        "/creators",
        view_func=SearchRockExplorerFeatureCreators.as_view("search_rock_explorer_feature_creators"),
    )
    app.register_blueprint(rock_explorer_bp, url_prefix="/api/rock-explorer")

    # The dev routes are unauthenticated helpers for local work, so production apps must not have them at all.
    if is_development_mode(app):
        _register_dev_routes(app)
