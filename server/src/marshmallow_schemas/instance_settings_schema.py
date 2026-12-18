from marshmallow import fields
from marshmallow_enum import EnumField

from extensions import ma
from marshmallow_schemas.file_schema import file_schema
from models.enums.starting_position_enum import StartingPositionEnum
from util.security_util import current_user_is_admin


class InstanceSettingsSchema(ma.SQLAlchemySchema):
    timeUpdated = fields.DateTime(attribute="time_updated")
    instanceName = fields.String(attribute="instance_name")
    copyrightOwner = fields.String(attribute="copyright_owner")
    mailGreeting = fields.String(attribute="mail_greeting")
    logoImage = fields.Nested(file_schema, attribute="logo_image")
    darkLogoImage = fields.Nested(file_schema, attribute="dark_logo_image")
    faviconImage = fields.Nested(file_schema, attribute="favicon_image")
    bgImage = fields.Nested(file_schema, attribute="bg_image")
    arrowColor = fields.String(attribute="arrow_color")
    arrowTextColor = fields.String(attribute="arrow_text_color")
    arrowHighlightColor = fields.String(attribute="arrow_highlight_color")
    arrowHighlightTextColor = fields.String(attribute="arrow_highlight_text_color")
    barChartColor = fields.String(attribute="bar_chart_color")
    barChartAccentColor = fields.String(attribute="bar_chart_accent_color")
    darkBarChartColor = fields.String(attribute="dark_bar_chart_color")
    darkBarChartAccentColor = fields.String(attribute="dark_bar_chart_accent_color")
    language = fields.String(attribute="language")
    timezone = fields.String(attribute="timezone")
    matomoTrackerUrl = fields.String(attribute="matomo_tracker_url")
    matomoSiteId = fields.String(attribute="matomo_site_id")
    condicasterApiKey = fields.Method("get_condicaster_api_key")
    condicasterEnabled = fields.Method("get_condicaster_enabled")
    mapBaseLayers = fields.List(fields.Dict(), attribute="map_base_layers", dump_default=list)
    mapOverlays = fields.List(fields.Dict(), attribute="map_overlays", dump_default=list)
    gymMode = fields.Boolean(attribute="gym_mode")
    landingPage = fields.Method("get_landing_page")
    landingPageSlug = fields.Method("get_landing_page_slug")
    skippedHierarchicalLayers = fields.Integer(attribute="skipped_hierarchical_layers")
    displayUserGrades = fields.Boolean(attribute="display_user_grades")
    colorLinesByScale = fields.Boolean(attribute="color_lines_by_scale")
    displayUserRatings = fields.Boolean(attribute="display_user_ratings")
    noClosedProjects = fields.Boolean(attribute="no_closed_projects")
    suggestionsEnabled = fields.Boolean(attribute="suggestions_enabled")
    moderatorGameEnabled = fields.Boolean(attribute="moderator_game_enabled")
    videoUploadsEnabled = fields.Boolean(attribute="video_uploads_enabled")
    softGating = fields.Boolean(attribute="soft_gating")
    faDefaultFormat = fields.String(attribute="fa_default_format")
    defaultStartingPosition = EnumField(StartingPositionEnum, by_value=True, attribute="default_starting_position")
    rankingPastWeeks = fields.Integer(attribute="ranking_past_weeks", allow_none=True)

    def get_condicaster_api_key(self, obj):
        # Visitors use this payload too. Only admins edit the settings, so only they see the key.
        if not current_user_is_admin():
            return None
        return obj.condicaster_api_key

    def get_condicaster_enabled(self, obj):
        return bool((obj.condicaster_api_key or "").strip())

    def get_landing_page(self, obj):
        return obj.effective_landing_page.value

    def get_landing_page_slug(self, obj):
        return obj.landing_page_slug


instance_settings_schema = InstanceSettingsSchema()
