from copy import deepcopy
from urllib.parse import urlparse

from flask import current_app, request
from flask.views import MethodView
from marshmallow import ValidationError
from webargs.flaskparser import parser

from error_handling.http_exceptions.bad_request import BadRequest
from error_handling.http_exceptions.conflict import Conflict
from error_handling.http_exceptions.unauthorized import Unauthorized
from extensions import db
from marshmallow_schemas.instance_settings_schema import instance_settings_schema
from messages.messages import ResponseMessage
from models.crag import Crag
from models.enums.landing_page_enum import LandingPageEnum
from models.instance_settings import InstanceSettings
from models.menu_page import MenuPage
from models.region import Region
from models.sector import Sector
from scheduler_jobs.closure_materialization import (
    reschedule_closure_materialization_job,
)
from scheduler_jobs.delete_unattached_files import (
    reschedule_unattached_file_cleanup_job,
)
from scheduler_jobs.topo_quality_week import reschedule_topo_quality_week_job
from util.auth_session import current_user, session_required
from util.scheduled_closure import request_closure_materialization
from util.storage_usage import category_bytes, storage_capacity_bytes
from util.tracker_script_source import tracker_script_source
from util.validators import http_url_validator
from webargs_schemas.instance_settings_args import (
    instance_settings_schema_cls,
)


def add_fixed_instance_settings(payload):
    """
    Adds non-editable settings to the instance settings response.
    """
    payload["maxFileSize"] = current_app.config["MAX_FILE_SIZE"]
    payload["maxImageSize"] = current_app.config["MAX_IMAGE_SIZE"]
    payload["sentryEnabled"] = current_app.config["SENTRY_ENABLED"]
    payload["sentryDsn"] = current_app.config["SENTRY_DSN"]
    return payload


def instance_settings_request_payload(instance_settings: InstanceSettings) -> dict:
    return {
        "instanceName": instance_settings.instance_name,
        "copyrightOwner": instance_settings.copyright_owner,
        "mailGreeting": instance_settings.mail_greeting,
        "logoImage": str(instance_settings.logo_image_id) if instance_settings.logo_image_id else None,
        "darkLogoImage": str(instance_settings.dark_logo_image_id) if instance_settings.dark_logo_image_id else None,
        "faviconImage": str(instance_settings.favicon_image_id) if instance_settings.favicon_image_id else None,
        "bgImage": str(instance_settings.bg_image_id) if instance_settings.bg_image_id else None,
        "arrowColor": instance_settings.arrow_color,
        "arrowTextColor": instance_settings.arrow_text_color,
        "arrowHighlightColor": instance_settings.arrow_highlight_color,
        "arrowHighlightTextColor": instance_settings.arrow_highlight_text_color,
        "barChartColor": instance_settings.bar_chart_color,
        "barChartAccentColor": instance_settings.bar_chart_accent_color,
        "darkBarChartColor": instance_settings.dark_bar_chart_color,
        "darkBarChartAccentColor": instance_settings.dark_bar_chart_accent_color,
        "language": instance_settings.language,
        "matomoTrackerUrl": instance_settings.matomo_tracker_url,
        "matomoSiteId": instance_settings.matomo_site_id,
        "condicasterApiKey": instance_settings.condicaster_api_key,
        "mapBaseLayers": deepcopy(instance_settings.map_base_layers or []),
        "mapOverlays": deepcopy(instance_settings.map_overlays or []),
        "gymMode": instance_settings.gym_mode,
        "landingPage": instance_settings.effective_landing_page.value,
        "landingPageSlug": instance_settings.landing_page_slug,
        "skippedHierarchicalLayers": instance_settings.skipped_hierarchical_layers,
        "displayUserGrades": instance_settings.display_user_grades,
        "colorLinesByScale": instance_settings.color_lines_by_scale,
        "displayUserRatings": instance_settings.display_user_ratings,
        "noClosedProjects": instance_settings.no_closed_projects,
        "suggestionsEnabled": instance_settings.suggestions_enabled,
        "moderatorGameEnabled": instance_settings.moderator_game_enabled,
        "videoUploadsEnabled": instance_settings.video_uploads_enabled,
        "softGating": instance_settings.soft_gating,
        "faDefaultFormat": instance_settings.fa_default_format.value,
        "defaultStartingPosition": instance_settings.default_starting_position.value,
        "rankingPastWeeks": instance_settings.ranking_past_weeks,
        "timezone": instance_settings.timezone,
    }


def merge_instance_settings_patch(current_payload: dict, patch_payload: dict) -> dict:
    merged = deepcopy(current_payload)
    for key, value in patch_payload.items():
        merged[key] = deepcopy(value)
    return merged


def load_instance_settings_payload(payload: dict) -> dict:
    try:
        return instance_settings_schema_cls().load(payload)
    except ValidationError as error:
        raise BadRequest(error.messages) from error


def apply_instance_settings_data(instance_settings: InstanceSettings, instance_settings_data: dict) -> None:
    instance_settings.instance_name = instance_settings_data["instanceName"]
    instance_settings.copyright_owner = instance_settings_data["copyrightOwner"]
    instance_settings.mail_greeting = instance_settings_data["mailGreeting"]
    instance_settings.logo_image_id = instance_settings_data["logoImage"]
    instance_settings.dark_logo_image_id = instance_settings_data["darkLogoImage"]
    instance_settings.favicon_image_id = instance_settings_data["faviconImage"]
    instance_settings.bg_image_id = instance_settings_data["bgImage"]
    instance_settings.arrow_color = instance_settings_data["arrowColor"]
    instance_settings.arrow_text_color = instance_settings_data["arrowTextColor"]
    instance_settings.arrow_highlight_color = instance_settings_data["arrowHighlightColor"]
    instance_settings.arrow_highlight_text_color = instance_settings_data["arrowHighlightTextColor"]
    instance_settings.bar_chart_color = instance_settings_data["barChartColor"]
    instance_settings.bar_chart_accent_color = instance_settings_data["barChartAccentColor"]
    instance_settings.dark_bar_chart_color = instance_settings_data["darkBarChartColor"]
    instance_settings.dark_bar_chart_accent_color = instance_settings_data["darkBarChartAccentColor"]
    instance_settings.language = instance_settings_data["language"]
    instance_settings.matomo_tracker_url = instance_settings_data["matomoTrackerUrl"]
    instance_settings.matomo_site_id = instance_settings_data["matomoSiteId"]
    _apply_condicaster_api_key(instance_settings, instance_settings_data["condicasterApiKey"])
    instance_settings.map_base_layers = list(instance_settings_data["mapBaseLayers"])
    instance_settings.map_overlays = list(instance_settings_data["mapOverlays"])
    instance_settings.gym_mode = instance_settings_data["gymMode"]
    apply_landing_page(instance_settings, instance_settings_data)
    instance_settings.display_user_grades = instance_settings_data["displayUserGrades"]
    instance_settings.color_lines_by_scale = instance_settings_data["colorLinesByScale"]
    instance_settings.display_user_ratings = instance_settings_data["displayUserRatings"]
    instance_settings.no_closed_projects = instance_settings_data["noClosedProjects"]
    instance_settings.suggestions_enabled = instance_settings_data["suggestionsEnabled"]
    instance_settings.moderator_game_enabled = instance_settings_data["moderatorGameEnabled"]
    instance_settings.video_uploads_enabled = instance_settings_data["videoUploadsEnabled"]
    instance_settings.soft_gating = instance_settings_data["softGating"]
    instance_settings.fa_default_format = instance_settings_data["faDefaultFormat"]
    instance_settings.default_starting_position = instance_settings_data["defaultStartingPosition"]
    instance_settings.ranking_past_weeks = instance_settings_data["rankingPastWeeks"]
    instance_settings.timezone = instance_settings_data["timezone"]


def _apply_condicaster_api_key(instance_settings: InstanceSettings, raw: str | None) -> None:
    from util.condicaster import (
        CondicasterApiKeyInvalid,
        CondicasterQuotaUnknown,
        assert_api_key_can_read_quota,
    )

    new_key = (raw or "").strip() or None
    current = (instance_settings.condicaster_api_key or "").strip() or None
    if new_key and new_key != current:
        try:
            assert_api_key_can_read_quota(new_key)
        except CondicasterApiKeyInvalid:
            raise BadRequest("CONDICASTER_API_KEY_INVALID") from None
        except CondicasterQuotaUnknown:
            raise BadRequest("CONDICASTER_API_KEY_UNAVAILABLE") from None
    instance_settings.condicaster_api_key = new_key


def apply_landing_page(instance_settings: InstanceSettings, instance_settings_data: dict) -> None:
    landing_page = instance_settings_data["landingPage"]
    slug = (instance_settings_data.get("landingPageSlug") or "").strip()
    if landing_page != LandingPageEnum.MENU_PAGE:
        instance_settings.landing_page = landing_page
        instance_settings.landing_menu_page_id = None
        return

    if not slug:
        raise BadRequest("landingPageSlug is required when landingPage is MENU_PAGE")
    menu_page = MenuPage.query.filter_by(slug=slug).first()
    if menu_page is None:
        raise BadRequest("landingPageSlug does not match a menu page")
    instance_settings.landing_page = LandingPageEnum.MENU_PAGE
    instance_settings.landing_menu_page_id = menu_page.id


def apply_skipped_hierarchical_layers(instance_settings: InstanceSettings, next_value: int) -> None:
    if next_value > instance_settings.skipped_hierarchical_layers:
        if next_value >= 1:
            if Crag.query.filter(Crag.slug != "_default").count() > 0:
                raise Conflict(ResponseMessage.MIGRATION_IMPOSSIBLE.value)
            if Crag.query.filter(Crag.slug == "_default").count() == 0:
                region = Region.return_it()
                crag = Crag()
                crag.name = region.name
                crag.slug = "_default"
                db.session.add(crag)

        if next_value >= 2:
            if Sector.query.filter(Sector.slug != "_default").count() > 0:
                raise Conflict(ResponseMessage.MIGRATION_IMPOSSIBLE.value)
            if Sector.query.filter(Sector.slug == "_default").count() == 0:
                region = Region.return_it()
                sector = Sector()
                sector.name = region.name
                sector.slug = "_default"
                sector.crag_id = Crag.get_id_by_slug("_default")
                db.session.add(sector)

    elif next_value < instance_settings.skipped_hierarchical_layers:
        if next_value <= 1:
            sector = Sector.find_by_slug("_default")
            sector.name = "ToBeRenamed"
            sector.slug = "toberenamed"
            db.session.add(sector)

        if next_value == 0:
            crag = Crag.find_by_slug("_default")
            crag.name = "ToBeRenamed"
            crag.slug = "toberenamed"
            db.session.add(crag)

    instance_settings.skipped_hierarchical_layers = next_value


def update_instance_settings_from_payload(instance_settings: InstanceSettings, instance_settings_data: dict):
    previous_timezone = instance_settings.timezone
    apply_instance_settings_data(instance_settings, instance_settings_data)
    apply_skipped_hierarchical_layers(
        instance_settings,
        instance_settings_data["skippedHierarchicalLayers"],
    )
    db.session.add(instance_settings)
    db.session.commit()

    if previous_timezone != instance_settings.timezone:
        app = current_app._get_current_object()
        reschedule_closure_materialization_job(app)
        reschedule_unattached_file_cleanup_job(app)
        reschedule_topo_quality_week_job(app)
        request_closure_materialization()


class GetStorageUsage(MethodView):
    @session_required(admin=True)
    def get(self):
        usage = category_bytes(db.session.connection())
        usage["capacity"] = storage_capacity_bytes()
        return usage, 200


class GetInstanceSettings(MethodView):
    def get(self):
        instance_settings: InstanceSettings = InstanceSettings.return_it()
        instance_settings_response = instance_settings_schema.dump(instance_settings)
        instance_settings_response = add_fixed_instance_settings(instance_settings_response)
        return instance_settings_response, 200


class GetTrackerScriptSource(MethodView):
    def get(self):
        """
        Answers 204 with the Matomo tracker's script source in X-Script-Src, or without
        that header when no https tracker is configured.

        The client nginx asks for it with auth_request when it serves index.html and adds
        the value to the script-src of its Content-Security-Policy. That way only the
        configured tracker can load scripts, and a changed tracker URL applies on the next
        page load without touching the nginx config.
        """
        instance_settings: InstanceSettings = InstanceSettings.return_it()
        headers = {}
        source = tracker_script_source(instance_settings.matomo_tracker_url)
        if source:
            headers["X-Script-Src"] = source
        return "", 204, headers


def check_tracker_url_change(current_payload: dict, patch_payload: dict) -> None:
    """
    Only the superadmin may change the Matomo tracker URL, and a new one must be https.

    The client loads a script from that URL for every visitor, and the script acts with
    the visitor's session. An admin who could set it could act as the superadmin.

    A value stored before these checks existed is not validated again, so it does not
    block unrelated saves.
    """
    if "matomoTrackerUrl" not in patch_payload:
        return
    if (patch_payload["matomoTrackerUrl"] or "") == (current_payload.get("matomoTrackerUrl") or ""):
        return
    if not current_user.superadmin:
        raise Unauthorized(ResponseMessage.UNAUTHORIZED.value)
    _validate_tracker_url(patch_payload["matomoTrackerUrl"])


def _validate_tracker_url(url) -> None:
    if url is None or url.strip() == "":
        return
    try:
        http_url_validator(url)
    except ValidationError as error:
        raise BadRequest(error.messages[0]) from error
    if urlparse(url.strip()).scheme != "https":
        raise BadRequest("The Matomo tracker URL must start with https://")


class UpdateInstanceSettings(MethodView):
    @session_required(admin=True)
    def patch(self):
        patch_payload = parser.parse(instance_settings_schema_cls(partial=True), request)
        instance_settings: InstanceSettings = InstanceSettings.return_it()
        current_payload = instance_settings_request_payload(instance_settings)
        check_tracker_url_change(current_payload, patch_payload)
        merged_payload = merge_instance_settings_patch(current_payload, patch_payload)
        instance_settings_data = load_instance_settings_payload(merged_payload)
        update_instance_settings_from_payload(instance_settings, instance_settings_data)

        instance_settings_response = instance_settings_schema.dump(instance_settings)
        instance_settings_response = add_fixed_instance_settings(instance_settings_response)
        return instance_settings_response, 200
