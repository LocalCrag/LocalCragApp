from extensions import db
from models.crag import Crag
from models.enums.fa_default_format_enum import FaDefaultFormatEnum
from models.enums.landing_page_enum import LandingPageEnum
from models.enums.starting_position_enum import StartingPositionEnum
from models.instance_settings import InstanceSettings
from models.sector import Sector


def _base_post_data(instance_settings=None, **overrides):
    if instance_settings is None:
        instance_settings = InstanceSettings.return_it()
    post_data = {
        "instanceName": "Gleesbouldering",
        "copyrightOwner": "Die Gleesards e.V.",
        "mailGreeting": "Best regards",
        "logoImage": None,
        "darkLogoImage": None,
        "faviconImage": None,
        "bgImage": None,
        "arrowColor": "#AAAAAA",
        "arrowTextColor": "#BBBBBB",
        "arrowHighlightColor": "#CCCCCC",
        "arrowHighlightTextColor": "#DDDDDD",
        "barChartColor": "rgb(213, 30, 39)",
        "barChartAccentColor": "rgb(250, 204, 21)",
        "darkBarChartColor": "rgb(248, 113, 113)",
        "darkBarChartAccentColor": "rgb(253, 224, 71)",
        # Admin-only. Defaults to the stored values so a moderator payload leaves them unchanged.
        "matomoTrackerUrl": instance_settings.matomo_tracker_url,
        "matomoSiteId": instance_settings.matomo_site_id,
        "mapBaseLayers": [],
        "mapOverlays": [],
        "gymMode": True,
        "displayUserGrades": True,
        "colorLinesByScale": True,
        "displayUserRatings": True,
        "noClosedProjects": True,
        "skippedHierarchicalLayers": instance_settings.skipped_hierarchical_layers,
        "faDefaultFormat": FaDefaultFormatEnum.DATE.value,
        "defaultStartingPosition": StartingPositionEnum.SIT.value,
        "rankingPastWeeks": 12,
        "language": "de",
        "timezone": "Europe/Berlin",
    }
    post_data.update(overrides)
    return post_data


def test_successful_get_instance_settings(client):
    instance_settings = InstanceSettings.return_it()

    rv = client.get("/api/instance-settings")
    assert rv.status_code == 200
    res = rv.json
    assert res["instanceName"] == instance_settings.instance_name
    assert res["copyrightOwner"] == instance_settings.copyright_owner
    assert res["mailGreeting"] == instance_settings.mail_greeting
    assert res["logoImage"] is None or res["logoImage"] == str(instance_settings.logo_image_id)
    assert res["faviconImage"] is None or res["faviconImage"] == str(instance_settings.favicon_image_id)
    assert res["bgImage"] is None or res["bgImage"] == str(instance_settings.bg_image_id)
    assert res["arrowColor"] == instance_settings.arrow_color
    assert res["arrowTextColor"] == instance_settings.arrow_text_color
    assert res["arrowHighlightColor"] == instance_settings.arrow_highlight_color
    assert res["arrowHighlightTextColor"] == instance_settings.arrow_highlight_text_color
    assert res["barChartColor"] == instance_settings.bar_chart_color
    assert res["barChartAccentColor"] == instance_settings.bar_chart_accent_color
    assert res["darkBarChartColor"] == instance_settings.dark_bar_chart_color
    assert res["darkBarChartAccentColor"] == instance_settings.dark_bar_chart_accent_color
    assert res["matomoTrackerUrl"] == instance_settings.matomo_tracker_url
    assert res["matomoSiteId"] == instance_settings.matomo_site_id
    assert res["mapBaseLayers"] == []
    assert res["mapOverlays"] == []
    assert res["maxFileSize"] == 5
    assert res["maxImageSize"] == 4
    assert res["sentryEnabled"] is False
    assert res["sentryDsn"] == ""
    assert res["gymMode"] == instance_settings.gym_mode
    assert res["landingPage"] == instance_settings.effective_landing_page.value
    assert res["landingPageSlug"] == instance_settings.landing_page_slug
    assert res["skippedHierarchicalLayers"] == instance_settings.skipped_hierarchical_layers
    assert res["displayUserGrades"] == instance_settings.display_user_grades
    assert res["colorLinesByScale"] == instance_settings.color_lines_by_scale
    assert res["displayUserRatings"] == instance_settings.display_user_ratings
    assert res["noClosedProjects"] == instance_settings.no_closed_projects
    assert res["moderatorGameEnabled"] == instance_settings.moderator_game_enabled
    assert res["softGating"] is False
    assert res["faDefaultFormat"] == instance_settings.fa_default_format.value
    assert res["defaultStartingPosition"] == instance_settings.default_starting_position.value
    assert res["rankingPastWeeks"] == instance_settings.ranking_past_weeks
    assert res["timezone"] == instance_settings.timezone
    assert res["condicasterApiKey"] is None
    assert res["condicasterEnabled"] is False


def test_condicaster_api_key_is_hidden_from_visitors(client, moderator_token):
    instance_settings = InstanceSettings.return_it()
    instance_settings.condicaster_api_key = "secret-key"
    db.session.commit()

    visitor = client.get("/api/instance-settings")
    assert visitor.status_code == 200
    assert visitor.json["condicasterApiKey"] is None
    assert visitor.json["condicasterEnabled"] is True

    moderator = client.get("/api/instance-settings", token=moderator_token)
    assert moderator.status_code == 200
    assert moderator.json["condicasterApiKey"] == "secret-key"
    assert moderator.json["condicasterEnabled"] is True

    cleared = client.patch(
        "/api/instance-settings",
        token=moderator_token,
        json={"condicasterApiKey": "  "},
    )
    assert cleared.status_code == 200
    assert cleared.json["condicasterApiKey"] is None
    assert cleared.json["condicasterEnabled"] is False
    assert InstanceSettings.return_it().condicaster_api_key is None


def test_condicaster_api_key_is_saved_after_the_quota_can_be_read(client, moderator_token, monkeypatch):
    calls = []

    def fake_request(path, api_key=None):
        calls.append((path, api_key))
        return {"daily_limit": 500, "used": 1, "remaining": 499}

    monkeypatch.setattr("util.condicaster._request", fake_request)
    rv = client.patch(
        "/api/instance-settings",
        token=moderator_token,
        json={"condicasterApiKey": "  live-key  "},
    )

    assert rv.status_code == 200
    assert rv.json["condicasterApiKey"] == "live-key"
    assert rv.json["condicasterEnabled"] is True
    assert calls == [("/api/v1/developer/usage", "live-key")]
    assert InstanceSettings.return_it().condicaster_api_key == "live-key"


def test_condicaster_api_key_is_rejected_when_the_quota_cannot_be_read(client, moderator_token, monkeypatch):
    from util.condicaster import CondicasterError

    def fake_request(path, api_key=None):
        raise CondicasterError(401)

    monkeypatch.setattr("util.condicaster._request", fake_request)
    rv = client.patch(
        "/api/instance-settings",
        token=moderator_token,
        json={"condicasterApiKey": "bad-key"},
    )

    assert rv.status_code == 400
    assert rv.json["message"] == "CONDICASTER_API_KEY_INVALID"
    assert InstanceSettings.return_it().condicaster_api_key is None


def test_successful_patch_instance_settings(client, admin_token, any_file):
    instance_settings = InstanceSettings.return_it()
    any_file_id = str(any_file.id)
    rv = client.patch(
        "/api/instance-settings",
        token=admin_token,
        json=_base_post_data(matomoTrackerUrl="https://matomo-example-2.localcrag.cloud", matomoSiteId="2"),
    )
    assert rv.status_code == 200, rv.json

    patch_data = {
        "logoImage": any_file_id,
        "faviconImage": any_file_id,
        "bgImage": any_file_id,
        "mailGreeting": "Best regards",
    }
    rv = client.patch("/api/instance-settings", token=admin_token, json=patch_data)
    assert rv.status_code == 200
    res = rv.json
    assert res["instanceName"] == "Gleesbouldering"
    assert res["copyrightOwner"] == "Die Gleesards e.V."
    assert res["mailGreeting"] == "Best regards"
    assert res["logoImage"]["id"] == any_file_id
    assert res["faviconImage"]["id"] == any_file_id
    assert res["bgImage"]["id"] == any_file_id
    assert res["arrowColor"] == "#AAAAAA"
    assert res["arrowTextColor"] == "#BBBBBB"
    assert res["arrowHighlightColor"] == "#CCCCCC"
    assert res["arrowHighlightTextColor"] == "#DDDDDD"
    assert res["barChartColor"] == "rgb(213, 30, 39)"
    assert res["barChartAccentColor"] == "rgb(250, 204, 21)"
    assert res["darkBarChartColor"] == "rgb(248, 113, 113)"
    assert res["darkBarChartAccentColor"] == "rgb(253, 224, 71)"
    assert res["matomoTrackerUrl"] == "https://matomo-example-2.localcrag.cloud"
    assert res["matomoSiteId"] == "2"
    assert res["mapBaseLayers"] == []
    assert res["mapOverlays"] == []
    assert res["maxFileSize"] == 5
    assert res["maxImageSize"] == 4
    assert res["sentryEnabled"] is False
    assert res["sentryDsn"] == ""
    assert res["gymMode"] is True
    assert res["landingPage"] == LandingPageEnum.NEWS.value
    assert res["landingPageSlug"] is None
    assert res["skippedHierarchicalLayers"] == instance_settings.skipped_hierarchical_layers
    assert res["displayUserRatings"] is True
    assert res["displayUserGrades"] is True
    assert res["colorLinesByScale"] is True
    assert res["noClosedProjects"] is True
    assert res["faDefaultFormat"] == FaDefaultFormatEnum.DATE.value
    assert res["defaultStartingPosition"] == StartingPositionEnum.SIT.value
    assert res["rankingPastWeeks"] == 12
    assert res["language"] == "de"
    assert res["timezone"] == "Europe/Berlin"
    assert res["softGating"] is False


def test_soft_gating_can_be_enabled(client, moderator_token):
    rv = client.patch(
        "/api/instance-settings",
        token=moderator_token,
        json={"softGating": True},
    )
    assert rv.status_code == 200, rv.json
    assert rv.json["softGating"] is True


def test_successful_patch_nullable_instance_settings_fields(client, admin_token, any_file):
    post_data = _base_post_data(
        logoImage=str(any_file.id),
        darkLogoImage=str(any_file.id),
        faviconImage=str(any_file.id),
        bgImage=str(any_file.id),
        matomoTrackerUrl="https://matomo.localcrag.example",
        matomoSiteId="42",
        rankingPastWeeks=8,
    )
    rv = client.patch("/api/instance-settings", token=admin_token, json=post_data)
    assert rv.status_code == 200, rv.json

    rv = client.patch(
        "/api/instance-settings",
        token=admin_token,
        json={
            "darkLogoImage": None,
            "bgImage": None,
            "matomoTrackerUrl": None,
            "matomoSiteId": None,
            "rankingPastWeeks": None,
        },
    )
    assert rv.status_code == 200, rv.json
    assert rv.json["darkLogoImage"] is None
    assert rv.json["bgImage"] is None
    assert rv.json["matomoTrackerUrl"] is None
    assert rv.json["matomoSiteId"] is None
    assert rv.json["rankingPastWeeks"] is None


def test_successful_patch_map_overlays(client, moderator_token, any_file):
    layers = [
        {
            "id": "dgm-hillshade",
            "name": "DGM Hillshade",
            "sourceKind": "tilejson",
            "url": "https://tiles.example.org/dgm/tiles.json",
            "type": "raster",
            "opacity": 0.45,
            "tileSize": 256,
            "layers": [],
        },
        {
            "id": "xyz-overlay",
            "name": "XYZ Overlay",
            "sourceKind": "tiles",
            "url": "https://tiles.example.org/{z}/{x}/{y}.png",
            "type": "raster",
            "opacity": 0.5,
            "tileSize": 512,
            "layers": [],
        },
        {
            "id": "naturschutz",
            "name": "Naturschutzgebiete",
            "sourceKind": "tiles",
            "url": "https://tiles.example.org/ns/{z}/{x}/{y}.pbf",
            "type": "vector",
            "opacity": 0.35,
            "tileSize": 256,
            "layers": [
                {
                    "name": "Naturschutzgebiet",
                    "sourceLayer": "nsg",
                    "paintMode": "solid",
                    "color": "#228B22",
                    "categoricalProperty": "",
                    "categoricalStops": [],
                    "defaultActive": True,
                },
                {
                    "name": "Landschaftsschutzgebiet",
                    "sourceLayer": "lsg",
                    "paintMode": "solid",
                    "color": "#1d3557",
                    "categoricalProperty": "",
                    "categoricalStops": [],
                    "defaultActive": False,
                },
            ],
        },
    ]
    rv = client.patch("/api/instance-settings", token=moderator_token, json={"mapOverlays": layers})
    assert rv.status_code == 200, rv.json
    assert rv.json["mapOverlays"] == layers

    rv = client.get("/api/instance-settings")
    assert rv.status_code == 200
    assert rv.json["mapOverlays"] == layers


def test_patch_map_overlays_preserves_existing_base_layers(client, moderator_token, any_file):
    base_layers = [
        {
            "id": "basemap-col",
            "name": "basemap.de Farbe",
            "styleUrl": "https://sgx.geodatenzentrum.de/gdz_basemapde_vektor/styles/bm_web_col.json",
            "topoDefault": True,
            "rockExplorerDefault": True,
            "defaultOverlayIds": [],
        }
    ]
    rv = client.patch(
        "/api/instance-settings",
        token=moderator_token,
        json=_base_post_data(
            logoImage=str(any_file.id),
            faviconImage=str(any_file.id),
            bgImage=str(any_file.id),
            mapBaseLayers=base_layers,
        ),
    )
    assert rv.status_code == 200, rv.json

    overlays = [
        {
            "id": "dgm-hillshade",
            "name": "DGM Hillshade",
            "sourceKind": "tilejson",
            "url": "https://tiles.example.org/dgm/tiles.json",
            "type": "raster",
            "opacity": 0.45,
            "tileSize": 256,
            "layers": [],
        }
    ]
    rv = client.patch("/api/instance-settings", token=moderator_token, json={"mapOverlays": overlays})
    assert rv.status_code == 200, rv.json
    assert rv.json["mapBaseLayers"] == base_layers
    assert rv.json["mapOverlays"] == overlays


def test_successful_patch_categorical_vector_overlay(client, moderator_token, any_file):
    layers = [
        {
            "id": "guek300",
            "name": "GÜK 300",
            "sourceKind": "tilejson",
            "url": "https://tiles.example.org/data/guek300.json",
            "type": "vector",
            "opacity": 0.4,
            "tileSize": 256,
            "layers": [
                {
                    "name": "Geologie",
                    "sourceLayer": "guek300",
                    "paintMode": "categorical",
                    "color": "#888888",
                    "categoricalProperty": "AERA",
                    "categoricalStops": [
                        {"value": "Känozoikum", "color": "#f4a261"},
                        {"value": "Mesozoikum", "color": "#2a9d8f"},
                    ],
                    "defaultActive": True,
                }
            ],
        }
    ]
    rv = client.patch("/api/instance-settings", token=moderator_token, json={"mapOverlays": layers})
    assert rv.status_code == 200, rv.json
    assert rv.json["mapOverlays"] == layers


def test_reject_categorical_vector_overlay_without_property(client, moderator_token, any_file):
    post_data = _base_post_data(
        logoImage=str(any_file.id),
        faviconImage=str(any_file.id),
        bgImage=str(any_file.id),
        mapOverlays=[
            {
                "id": "guek300",
                "name": "GÜK 300",
                "sourceKind": "tilejson",
                "url": "https://tiles.example.org/data/guek300.json",
                "type": "vector",
                "opacity": 0.4,
                "layers": [
                    {
                        "name": "Geologie",
                        "sourceLayer": "guek300",
                        "paintMode": "categorical",
                        "color": "#888888",
                        "categoricalProperty": "",
                        "categoricalStops": [{"value": "A", "color": "#111111"}],
                        "defaultActive": True,
                    }
                ],
            }
        ],
    )
    rv = client.patch("/api/instance-settings", token=moderator_token, json={"mapOverlays": post_data["mapOverlays"]})
    assert rv.status_code == 400


def test_reject_vector_overlay_without_source_layer(client, moderator_token, any_file):
    post_data = _base_post_data(
        logoImage=str(any_file.id),
        faviconImage=str(any_file.id),
        bgImage=str(any_file.id),
        mapOverlays=[
            {
                "id": "naturschutz",
                "name": "Naturschutzgebiete",
                "sourceKind": "tilejson",
                "url": "https://tiles.example.org/ns/tiles.json",
                "type": "vector",
                "opacity": 0.35,
                "layers": [],
            }
        ],
    )
    rv = client.patch("/api/instance-settings", token=moderator_token, json=post_data)
    assert rv.status_code == 400


def test_successful_patch_map_base_layers(client, moderator_token, any_file):
    layers = [
        {
            "id": "basemap-col",
            "name": "basemap.de Farbe",
            "styleUrl": "https://sgx.geodatenzentrum.de/gdz_basemapde_vektor/styles/bm_web_col.json",
            "topoDefault": True,
            "rockExplorerDefault": True,
            "defaultOverlayIds": ["dgm-hillshade"],
        },
        {
            "id": "maptiler-topo",
            "name": "Topo",
            "styleUrl": "https://api.maptiler.com/maps/topo-v2/style.json?key=abc",
            "topoDefault": False,
            "rockExplorerDefault": False,
            "defaultOverlayIds": [],
        },
    ]
    rv = client.patch("/api/instance-settings", token=moderator_token, json={"mapBaseLayers": layers})
    assert rv.status_code == 200, rv.json
    assert rv.json["mapBaseLayers"] == layers

    rv = client.get("/api/instance-settings")
    assert rv.status_code == 200
    assert rv.json["mapBaseLayers"] == layers


def test_patch_map_base_layers_preserves_existing_overlays(client, moderator_token, any_file):
    overlays = [
        {
            "id": "dgm-hillshade",
            "name": "DGM Hillshade",
            "sourceKind": "tilejson",
            "url": "https://tiles.example.org/dgm/tiles.json",
            "type": "raster",
            "opacity": 0.45,
            "tileSize": 256,
            "layers": [],
        }
    ]
    rv = client.patch(
        "/api/instance-settings",
        token=moderator_token,
        json=_base_post_data(
            logoImage=str(any_file.id),
            faviconImage=str(any_file.id),
            bgImage=str(any_file.id),
            mapOverlays=overlays,
        ),
    )
    assert rv.status_code == 200, rv.json

    base_layers = [
        {
            "id": "basemap-col",
            "name": "basemap.de Farbe",
            "styleUrl": "https://sgx.geodatenzentrum.de/gdz_basemapde_vektor/styles/bm_web_col.json",
            "topoDefault": True,
            "rockExplorerDefault": True,
            "defaultOverlayIds": ["dgm-hillshade"],
        }
    ]
    rv = client.patch("/api/instance-settings", token=moderator_token, json={"mapBaseLayers": base_layers})
    assert rv.status_code == 200, rv.json
    assert rv.json["mapOverlays"] == overlays
    assert rv.json["mapBaseLayers"] == base_layers


def test_reject_map_base_layers_without_topo_default(client, moderator_token, any_file):
    post_data = _base_post_data(
        logoImage=str(any_file.id),
        faviconImage=str(any_file.id),
        bgImage=str(any_file.id),
        mapBaseLayers=[
            {
                "id": "basemap-col",
                "name": "basemap.de Farbe",
                "styleUrl": "https://sgx.geodatenzentrum.de/gdz_basemapde_vektor/styles/bm_web_col.json",
                "topoDefault": False,
                "rockExplorerDefault": True,
                "defaultOverlayIds": [],
            }
        ],
    )
    rv = client.patch(
        "/api/instance-settings", token=moderator_token, json={"mapBaseLayers": post_data["mapBaseLayers"]}
    )
    assert rv.status_code == 400, rv.json


def test_reject_map_base_layers_without_rock_explorer_default(client, moderator_token, any_file):
    post_data = _base_post_data(
        logoImage=str(any_file.id),
        faviconImage=str(any_file.id),
        bgImage=str(any_file.id),
        mapBaseLayers=[
            {
                "id": "basemap-col",
                "name": "basemap.de Farbe",
                "styleUrl": "https://sgx.geodatenzentrum.de/gdz_basemapde_vektor/styles/bm_web_col.json",
                "topoDefault": True,
                "rockExplorerDefault": False,
                "defaultOverlayIds": [],
            }
        ],
    )
    rv = client.patch(
        "/api/instance-settings", token=moderator_token, json={"mapBaseLayers": post_data["mapBaseLayers"]}
    )
    assert rv.status_code == 400, rv.json


def test_reject_invalid_map_base_layer_url(client, moderator_token, any_file):
    post_data = _base_post_data(
        logoImage=str(any_file.id),
        faviconImage=str(any_file.id),
        bgImage=str(any_file.id),
        mapBaseLayers=[
            {
                "id": "bad",
                "name": "Bad",
                "styleUrl": "ftp://example.org/style.json",
                "topoDefault": True,
                "rockExplorerDefault": True,
                "defaultOverlayIds": [],
            }
        ],
    )
    rv = client.patch("/api/instance-settings", token=moderator_token, json=post_data)
    assert rv.status_code == 400, rv.json


def test_reject_invalid_map_overlay_url(client, moderator_token, any_file):
    post_data = _base_post_data(
        logoImage=str(any_file.id),
        faviconImage=str(any_file.id),
        bgImage=str(any_file.id),
        mapOverlays=[
            {
                "id": "bad",
                "name": "Bad",
                "sourceKind": "tilejson",
                "url": "ftp://tiles.example.org/tiles.json",
                "type": "raster",
                "opacity": 0.5,
                "tileSize": 256,
            }
        ],
    )
    rv = client.patch("/api/instance-settings", token=moderator_token, json=post_data)
    assert rv.status_code == 400, rv.json


def test_reject_tiles_url_missing_xyz(client, moderator_token, any_file):
    post_data = _base_post_data(
        logoImage=str(any_file.id),
        faviconImage=str(any_file.id),
        bgImage=str(any_file.id),
        mapOverlays=[
            {
                "id": "bad-tiles",
                "name": "Bad Tiles",
                "sourceKind": "tiles",
                "url": "https://tiles.example.org/no-tokens.png",
                "type": "raster",
                "opacity": 0.5,
                "tileSize": 256,
            }
        ],
    )
    rv = client.patch("/api/instance-settings", token=moderator_token, json=post_data)
    assert rv.status_code == 400, rv.json


def test_successful_change_skipped_hierarchical_layers(client, moderator_token, any_file):
    # Clean database
    crags = Crag.query.all()
    for crag in crags:
        db.session.delete(crag)

    post_data = _base_post_data(
        logoImage=str(any_file.id),
        faviconImage=str(any_file.id),
        bgImage=str(any_file.id),
        skippedHierarchicalLayers=2,
        defaultStartingPosition=StartingPositionEnum.STAND.value,
        rankingPastWeeks=None,
        language="en",
        timezone="UTC",
    )
    rv = client.patch("/api/instance-settings", token=moderator_token, json=post_data)
    assert rv.status_code == 200

    crag = Crag.find_by_slug("_default")
    assert crag is not None

    sector = Sector.find_by_slug("_default")
    assert sector is not None


def test_successful_patch_landing_page(client, moderator_token):
    rv = client.patch(
        "/api/instance-settings",
        token=moderator_token,
        json={"landingPage": LandingPageEnum.TOPO.value},
    )
    assert rv.status_code == 200, rv.json
    assert rv.json["landingPage"] == LandingPageEnum.TOPO.value

    instance_settings = InstanceSettings.return_it()
    assert instance_settings.landing_page == LandingPageEnum.TOPO


def test_successful_patch_menu_page_landing_page(client, moderator_token):
    rv = client.post(
        "/api/menu-pages",
        token=moderator_token,
        json={"title": "Landing Target", "text": "<p>Welcome</p>"},
    )
    assert rv.status_code == 201, rv.json
    slug = rv.json["slug"]

    rv = client.patch(
        "/api/instance-settings",
        token=moderator_token,
        json={"landingPage": LandingPageEnum.MENU_PAGE.value, "landingPageSlug": slug},
    )
    assert rv.status_code == 200, rv.json
    assert rv.json["landingPage"] == LandingPageEnum.MENU_PAGE.value
    assert rv.json["landingPageSlug"] == slug

    rv = client.patch(
        "/api/instance-settings",
        token=moderator_token,
        json={"landingPage": LandingPageEnum.TOPO.value},
    )
    assert rv.status_code == 200, rv.json
    assert rv.json["landingPage"] == LandingPageEnum.TOPO.value
    assert rv.json["landingPageSlug"] is None


def test_reject_menu_page_landing_without_slug(client, moderator_token):
    rv = client.patch(
        "/api/instance-settings",
        token=moderator_token,
        json={"landingPage": LandingPageEnum.MENU_PAGE.value, "landingPageSlug": None},
    )
    assert rv.status_code == 400, rv.json


def test_reject_unknown_menu_page_landing(client, moderator_token):
    rv = client.patch(
        "/api/instance-settings",
        token=moderator_token,
        json={"landingPage": LandingPageEnum.MENU_PAGE.value, "landingPageSlug": "missing-page"},
    )
    assert rv.status_code == 400, rv.json


def test_deleting_landing_menu_page_falls_back_to_news(client, moderator_token):
    rv = client.post(
        "/api/menu-pages",
        token=moderator_token,
        json={"title": "Temporary Landing", "text": "<p>Temporary</p>"},
    )
    assert rv.status_code == 201, rv.json
    slug = rv.json["slug"]
    rv = client.patch(
        "/api/instance-settings",
        token=moderator_token,
        json={"landingPage": LandingPageEnum.MENU_PAGE.value, "landingPageSlug": slug},
    )
    assert rv.status_code == 200, rv.json

    rv = client.delete(f"/api/menu-pages/{slug}", token=moderator_token)
    assert rv.status_code == 204, rv.json

    rv = client.get("/api/instance-settings")
    assert rv.status_code == 200
    assert rv.json["landingPage"] == LandingPageEnum.NEWS.value
    assert rv.json["landingPageSlug"] is None


def test_reject_unknown_landing_page(client, moderator_token):
    rv = client.patch(
        "/api/instance-settings",
        token=moderator_token,
        json={"landingPage": "https://example.invalid"},
    )
    assert rv.status_code == 400, rv.json


def test_successful_patch_timezone(client, moderator_token, any_file):
    rv = client.patch(
        "/api/instance-settings",
        token=moderator_token,
        json={"timezone": "UTC"},
    )
    assert rv.status_code == 200, rv.json
    assert rv.json["timezone"] == "UTC"


def test_error_conflict_skipped_hierarchical_layers(client, moderator_token, any_file):
    post_data = _base_post_data(
        logoImage=str(any_file.id),
        faviconImage=str(any_file.id),
        bgImage=str(any_file.id),
        skippedHierarchicalLayers=2,
        defaultStartingPosition=StartingPositionEnum.STAND.value,
        rankingPastWeeks=4,
        language="en",
        timezone="UTC",
    )
    rv = client.patch("/api/instance-settings", token=moderator_token, json=post_data)
    assert rv.status_code == 409, rv.json


def test_matomo_settings_are_admin_only(client, admin_token, moderator_token):
    instance_settings = InstanceSettings.return_it()
    instance_settings.matomo_tracker_url = "https://matomo.localcrag.example"
    instance_settings.matomo_site_id = "1"
    db.session.add(instance_settings)
    db.session.commit()

    for patch in (
        {"matomoTrackerUrl": "https://attacker.example"},
        {"matomoSiteId": "2"},
        {"matomoTrackerUrl": None},
    ):
        rv = client.patch("/api/instance-settings", token=moderator_token, json=patch)
        assert rv.status_code == 401, patch

    # The analytics tab resends the stored values together with other fields.
    unchanged = client.patch(
        "/api/instance-settings",
        token=moderator_token,
        json={"matomoTrackerUrl": "https://matomo.localcrag.example", "matomoSiteId": "1", "condicasterApiKey": None},
    )
    assert unchanged.status_code == 200, unchanged.json

    changed = client.patch(
        "/api/instance-settings",
        token=admin_token,
        json={"matomoTrackerUrl": "https://stats.localcrag.example", "matomoSiteId": "2"},
    )
    assert changed.status_code == 200, changed.json
    assert changed.json["matomoTrackerUrl"] == "https://stats.localcrag.example"
    assert changed.json["matomoSiteId"] == "2"


def test_matomo_tracker_url_must_be_https(client, admin_token, moderator_token):
    for url in ("http://matomo.localcrag.example", "javascript:alert(1)", "//attacker.example", "matomo"):
        rv = client.patch("/api/instance-settings", token=admin_token, json={"matomoTrackerUrl": url})
        assert rv.status_code == 400, url

    # A value stored before the check does not block unrelated saves.
    instance_settings = InstanceSettings.return_it()
    instance_settings.matomo_tracker_url = "http://legacy.localcrag.example"
    db.session.add(instance_settings)
    db.session.commit()
    rv = client.patch("/api/instance-settings", token=moderator_token, json={"mailGreeting": "Cheers"})
    assert rv.status_code == 200, rv.json
