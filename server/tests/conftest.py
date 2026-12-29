import os
import shutil
from collections import namedtuple
from datetime import timedelta
from types import SimpleNamespace

import boto3
import botocore
import moto
import pytest
from flask import current_app
from sqlalchemy import URL, create_engine, inspect, text
from sqlalchemy.event import listen
from sqlalchemy.exc import ProgrammingError
from sqlalchemy.orm import scoped_session, sessionmaker

from app import app
from extensions import db
from migrations.util_scripts.add_scales import add_scales
from models.account_settings import AccountSettings
from models.area import Area
from models.ascent import Ascent
from models.base_entity import set_created_by_ids
from models.crag import Crag
from models.enums.line_type_enum import LineTypeEnum
from models.enums.map_marker_type_enum import MapMarkerType
from models.enums.menu_item_position_enum import MenuItemPositionEnum
from models.enums.menu_item_type_enum import MenuItemTypeEnum
from models.enums.starting_position_enum import StartingPositionEnum
from models.file import File
from models.gallery_image import GalleryImage
from models.instance_settings import InstanceSettings
from models.line import Line
from models.line_path import LinePath
from models.map_marker import MapMarker
from models.menu_item import MenuItem
from models.menu_page import MenuPage
from models.mixins.has_slug import update_slugs
from models.mixins.is_searchable import create_searchables, update_searchables
from models.post import Post
from models.ranking import Ranking
from models.recent_search import RecentSearch
from models.region import Region
from models.secret_topo_entity import cleanup_deleted_secret_registry_entries
from models.sector import Sector
from models.session import Session
from models.tag import Tag
from models.topo_image import TopoImage
from models.user import User
from models.video import Video
from util.auth_session import CSRF_COOKIE_NAME, SESSION_COOKIE_NAME
from util.topo_contribution import award_topo_points

# Every test client shares one address, so the per-IP login and mail limits would trip mid-suite.
app.config["RATE_LIMIT_ENABLED"] = False
# Tests count SMTP calls right after a request, so mails are sent inside it.
app.config["MAIL_SEND_IN_BACKGROUND"] = False
# Each test runs in one transaction on a single connection. The grade update thread would share that
# connection with the test and its teardown, which can hang the run.
app.config["ASCENT_GRADE_UPDATE_IN_BACKGROUND"] = False

TestAuth = namedtuple("TestAuth", ["session_id", "csrf_token"])


def _create_test_auth(email: str) -> TestAuth:
    user = User.find_by_email(email)
    session = Session.create_for_user(user, timedelta(days=1))
    return TestAuth(session_id=session.cookie_value, csrf_token=session.csrf_token)


@pytest.fixture(scope="session", autouse=True)
def setup_db():
    with app.app_context():
        try:
            # To create the database if not exists, we need to remove it from the URL
            main_url = db.engine.url
            engine = create_engine(
                URL.create(
                    main_url.drivername,
                    main_url.username,
                    main_url.password,
                    main_url.host,
                    main_url.port,
                    "postgres",
                    main_url.query,
                ),
                isolation_level="AUTOCOMMIT",
            )
            try:
                # psycopg 3 keeps the connection in a transaction, so CREATE DATABASE
                # has to run with autocommit rather than a manual COMMIT statement.
                with engine.connect() as conn:
                    conn.execute(text(f"CREATE DATABASE {main_url.database}"))
            finally:
                engine.dispose()
        except ProgrammingError:
            # Database already exists
            pass

        db.drop_all()  # In case a previous cleanup failed
        db.create_all()
        fill_db_with_sample_data()

        yield None
        db.drop_all()


@pytest.fixture(autouse=True)
def db_session():
    with app.app_context():
        connection = db.engine.connect()
        transaction = connection.begin()
        saved_session = db.session
        db.session = scoped_session(sessionmaker(bind=connection))
        # We need to re-register all handlers, as we change the session
        listen(db.session, "before_flush", update_slugs)
        listen(db.session, "before_flush", set_created_by_ids)
        listen(db.session, "before_flush", award_topo_points)
        listen(db.session, "before_flush", update_searchables)
        listen(db.session, "before_flush", cleanup_deleted_secret_registry_entries)
        listen(db.session, "after_flush", create_searchables)
        yield db.session
        transaction.rollback()
        connection.close()
        db.session.remove()
        db.session = saved_session


# Halfway through a 30 s TOTP step. Tests that generate authenticator codes freeze the
# server's TOTP clock here, so a step boundary can never fall between two requests.
TOTP_TEST_TIME = 1_800_000_015


@pytest.fixture
def frozen_totp_clock(monkeypatch):
    import util.two_factor

    monkeypatch.setattr(util.two_factor, "time", SimpleNamespace(time=lambda: TOTP_TEST_TIME))
    return TOTP_TEST_TIME


@pytest.fixture
def any_file():
    return File.query.first()


@pytest.fixture
def clean_db():
    """
    Fixture to run test with a clean database.
    We cannot use drop_all + create_all as we still want to leverage the rollback feature of the db_session fixture.
    """
    table_names = inspect(db.engine).get_table_names()
    with db.session.begin():  # Use transaction
        for table_name in table_names:
            db.session.execute(text(f"TRUNCATE TABLE {table_name} RESTART IDENTITY CASCADE"))
    db.session.commit()


@pytest.fixture
def client():
    # Monkey patch test_client for session-cookie authenticated requests.
    client = app.test_client()
    client.open_wrapped = client.open.__get__(client, client.__class__)

    def open_wrapper(self, *args, **kwargs):
        headers = dict(kwargs.get("headers") or {})
        auth = kwargs.pop("token", None)
        if auth is not None:
            client.set_cookie(SESSION_COOKIE_NAME, auth.session_id)
            client.set_cookie(CSRF_COOKIE_NAME, auth.csrf_token)
            method = (kwargs.get("method") or "GET").upper()
            if method not in ("GET", "HEAD", "OPTIONS", "TRACE"):
                headers.setdefault("X-CSRF-Token", auth.csrf_token)
        else:
            # Avoid leaking prior authenticated cookies into anonymous calls,
            # unless the caller set Cookie headers explicitly (e.g. stale-session tests).
            if "Cookie" not in headers:
                client.delete_cookie(SESSION_COOKIE_NAME)
                client.delete_cookie(CSRF_COOKIE_NAME)
        kwargs["headers"] = headers
        return client.open_wrapped(*args, **kwargs)

    client.open = open_wrapper.__get__(client, client.__class__)
    return client


@pytest.fixture()
def gym_mode():
    instance_settings = InstanceSettings.return_it()
    instance_settings.gym_mode = True
    db.session.add(instance_settings)


@pytest.fixture
def superadmin_token():
    return _create_test_auth("superadmin@localcrag.invalid.org")


@pytest.fixture
def admin_token():
    return _create_test_auth("admin@localcrag.invalid.org")


@pytest.fixture
def moderator_token():
    return _create_test_auth("moderator@localcrag.invalid.org")


@pytest.fixture
def member_token():
    return _create_test_auth("member@localcrag.invalid.org")


@pytest.fixture
def user_token():
    return _create_test_auth("user@localcrag.invalid.org")


@pytest.fixture
def s3_mock():
    with app.app_context():
        mock = moto.mock_aws()
        try:
            mock.start()
            session = boto3.session.Session()
            client = session.client(
                "s3",
                endpoint_url=current_app.config["S3_ENDPOINT"],
                config=botocore.config.Config(s3={"addressing_style": current_app.config["S3_ADDRESSING"]}),
                region_name=current_app.config["S3_REGION"],
                aws_access_key_id=current_app.config["S3_USER"],
                aws_secret_access_key=current_app.config["S3_PASSWORD"],
            )
            client.create_bucket(
                Bucket=app.config["S3_BUCKET"],
                CreateBucketConfiguration={"LocationConstraint": app.config["S3_REGION"]},
            )
            yield client
        finally:
            mock.stop()


def remove_upload_test_files():
    extensions = ["jpg", "jpeg", "png", "bmp", "gif", "pdf"]
    for extension in extensions:
        if os.path.exists("uploads/test-uuid.{}".format(extension)):
            os.remove("uploads/test-uuid.{}".format(extension))
        if os.path.exists("uploads/test-uuid_xs.{}".format(extension)):
            os.remove("uploads/test-uuid_xs.{}".format(extension))
        if os.path.exists("uploads/test-uuid_s.{}".format(extension)):
            os.remove("uploads/test-uuid_s.{}".format(extension))
        if os.path.exists("uploads/test-uuid_m.{}".format(extension)):
            os.remove("uploads/test-uuid_m.{}".format(extension))
        if os.path.exists("uploads/test-uuid_l.{}".format(extension)):
            os.remove("uploads/test-uuid_l.{}".format(extension))
        if os.path.exists("uploads/test-uuid_xl.{}".format(extension)):
            os.remove("uploads/test-uuid_xl.{}".format(extension))


def copy_required_upload_files():
    """
    Copies all images that need to physically exist for the tests (not just in the DB but as file).
    """
    if not os.path.isdir("uploads"):
        os.makedirs("uploads")

    # Reaction form image for PDF generator test
    shutil.copyfile("../tests/assets/test_image_271_186.png", "uploads/6bbf1ddf-81d0-4229-825c-efb7633eb837.png")
    # Files used as analysis PDF
    shutil.copyfile("../tests/assets/test_pdf.pdf", "uploads/vx-200-manual.pdf")
    shutil.copyfile("../tests/assets/test_pdf.pdf", "uploads/vx-200-manual-2.pdf")


@pytest.fixture
def clean_test_uploads():
    remove_upload_test_files()


@pytest.fixture(scope="session", autouse=True)
def clean_uploads_after_all_tests():
    remove_upload_test_files()
    copy_required_upload_files()


def fill_db_with_sample_data():
    add_scales()

    user = User()
    user.email = "superadmin@localcrag.invalid.org"
    user.password = User.generate_hash("superadmin")
    user.firstname = "superadmin"
    user.lastname = "superadmin"
    user.activated = True
    user.superadmin = True
    user.admin = True
    user.moderator = True
    user.member = True
    db.session.add(user)
    db.session.flush()
    db.session.add(AccountSettings(user_id=user.id))

    user = User()
    user.email = "admin@localcrag.invalid.org"
    user.password = User.generate_hash("admin")
    user.firstname = "admin"
    user.lastname = "admin"
    user.activated = True
    user.superadmin = False
    user.admin = True
    user.moderator = True
    user.member = True
    db.session.add(user)
    db.session.flush()
    db.session.add(AccountSettings(user_id=user.id))

    user = User()
    user.email = "moderator@localcrag.invalid.org"
    user.password = user.generate_hash("moderator")
    user.firstname = "moderator"
    user.lastname = "moderator"
    user.activated = True
    user.superadmin = False
    user.admin = False
    user.moderator = True
    user.member = True
    db.session.add(user)
    db.session.flush()
    db.session.add(AccountSettings(user_id=user.id))

    user = User()
    user.email = "member@localcrag.invalid.org"
    user.password = User.generate_hash("member")
    user.firstname = "member"
    user.lastname = "member"
    user.activated = True
    user.superadmin = False
    user.admin = False
    user.moderator = False
    user.member = True
    db.session.add(user)
    db.session.flush()
    db.session.add(AccountSettings(user_id=user.id))

    user = User()
    user.email = "user@localcrag.invalid.org"
    user.password = User.generate_hash("user")
    user.firstname = "user"
    user.lastname = "user"
    user.activated = True
    user.superadmin = False
    user.admin = False
    user.moderator = False
    user.member = False
    db.session.add(user)
    db.session.flush()
    db.session.add(AccountSettings(user_id=user.id))

    admin_id = User.find_by_email("admin@localcrag.invalid.org").id

    region = Region()
    region.id = "d2c864b4-ca80-4d01-a8bf-41521182b5d4"
    region.name = "Ticino"
    region.description = "Great region"
    db.session.add(region)

    crag = Crag()
    crag.name = "Brione"
    crag.description = "<p>Long description of Brione.</p>"
    crag.rules = "<p>Brione rules.</p>"
    crag.short_description = "Short description of Brione"
    crag.order_index = 0
    db.session.add(crag)

    crag = Crag()
    crag.name = "Chironico"
    crag.description = "<p>Long description of Chironico</p>"
    crag.rules = "<p>Brione rules.</p>"
    crag.short_description = "Short description of Chironico"
    crag.order_index = 1
    db.session.add(crag)

    sector = Sector()
    sector.name = "Pampelmousse"
    sector.description = "<p>Long description of Pampelmousse</p>"
    sector.short_description = "Short description of Pampelmousse"
    sector.crag_id = Crag.get_id_by_slug("brione")
    sector.order_index = 0
    db.session.add(sector)

    sector = Sector()
    sector.name = "Upper Brione"
    sector.description = ""
    sector.short_description = ""
    sector.crag_id = Crag.get_id_by_slug("brione")
    sector.order_index = 1
    db.session.add(sector)

    area = Area()
    area.name = "Shark Attack"
    area.description = "<p>General info about Shark Attack.</p>"
    area.sector_id = Sector.get_id_by_slug("pampelmousse")
    area.order_index = 0
    db.session.add(area)

    area = Area()
    area.name = "Another Area"
    area.description = ""
    area.sector_id = Sector.get_id_by_slug("pampelmousse")
    area.order_index = 1
    db.session.add(area)

    line = Line()
    line.name = "The Vessel"
    line.description = "<p>A normal staircase.</p>"
    line.type = LineTypeEnum.BOULDER
    line.area_id = Area.get_id_by_slug("shark-attack")
    line.author_rating = 1
    line.user_rating = 1
    line.grade_scale = "FB"
    line.author_grade_value = 20
    line.user_grade_value = 20
    line.starting_position = StartingPositionEnum.STAND
    db.session.add(line)

    line = Line()
    line.name = "Super-Spreader"
    line.description = "<p>Awesome fridge boulder!</p>"
    line.type = LineTypeEnum.BOULDER
    line.area_id = Area.get_id_by_slug("shark-attack")
    line.author_rating = 5
    line.user_rating = 3
    line.fa_year = 2024
    line.fa_name = "Felix Engelmann"
    line.grade_scale = "FB"
    line.author_grade_value = 22
    line.user_grade_value = 22
    line.starting_position = StartingPositionEnum.SIT
    line.no_topout = True
    line.overhang = True
    line.athletic = True
    line.cruxy = True
    line.sloper = True
    line.compression = True
    line.videos = [Video.from_dict({"url": "https://www.youtube.com/watch?v=8A_9oHuTkQA", "title": ""}, 0)]
    db.session.add(line)

    ascent = Ascent()
    ascent.fa = True
    ascent.hard = True
    ascent.grade_value = 22
    ascent.rating = 3
    ascent.comment = "Yeeha!"
    ascent.date = "2024-04-16"
    ascent.ascent_date = "2024-04-16"
    ascent.created_by_id = admin_id
    ascent.with_kneepad = True
    ascent.line_id = Line.get_id_by_slug("super-spreader")
    db.session.add(ascent)

    post = Post()
    post.title = "My First Post"
    post.text = "<p>Yay, you've got mail!</p>"
    post.created_by_id = admin_id
    db.session.add(post)

    post = Post()
    post.title = "New boulders in Brione!"
    post.text = "<p>Felix and Fabian developed some cool new lines in Upper Brione, go check them out!</p>"
    post.created_by_id = admin_id
    db.session.add(post)

    file = File()
    file.original_filename = "test.jpg"
    file.width = 200
    file.height = 200
    file.thumbnail_xs = True
    file.thumbnail_s = True
    file.filename = "ed22745d-ce4a-49f1-b9af-d29918d07923.jpg"
    file.created_by_id = admin_id
    db.session.add(file)

    file = File()
    file.original_filename = "Hotpot (5).png"
    file.width = 512
    file.height = 512
    file.thumbnail_xs = True
    file.thumbnail_s = True
    file.thumbnail_m = True
    file.filename = "f7b185e048994c178d1bcee8364a0eed.png"
    file.created_by_id = admin_id
    db.session.add(file)

    file = File()
    file.original_filename = "signal-2023-03-05-020104_003.jpeg"
    file.width = 1152
    file.height = 2048
    file.thumbnail_xs = True
    file.thumbnail_s = True
    file.thumbnail_m = True
    file.thumbnail_l = True
    file.thumbnail_xl = True
    file.filename = "556c457bf2984a3d83d34d8fa486fea9.jpeg"
    file.created_by_id = admin_id
    db.session.add(file)

    file = File()
    file.original_filename = "Hotpot (5).png"
    file.width = 512
    file.height = 512
    file.thumbnail_xs = True
    file.thumbnail_s = True
    file.thumbnail_m = True
    file.filename = "f4947937541045fdade9cfdf5cdb5afa.png"
    file.created_by_id = admin_id
    db.session.add(file)

    file = File()
    file.original_filename = "signal-2023-03-05-020104_003.jpeg"
    file.width = 1152
    file.height = 2048
    file.thumbnail_xs = True
    file.thumbnail_s = True
    file.thumbnail_m = True
    file.thumbnail_l = True
    file.thumbnail_xl = True
    file.filename = "70ea657f1c744d8da30b0104651129b0.jpeg"
    file.created_by_id = admin_id
    db.session.add(file)

    file = File()
    file.original_filename = "Love it or leave it.JPG"
    file.width = 3456
    file.height = 4608
    file.thumbnail_xs = True
    file.thumbnail_s = True
    file.thumbnail_m = True
    file.thumbnail_l = True
    file.thumbnail_xl = True
    file.filename = "678a49a6ebc94a55afcac1185af80ce6.jpeg"
    file.created_by_id = admin_id
    db.session.add(file)

    file = File()
    file.original_filename = "Hate it or love it.JPG"
    file.width = 4608
    file.height = 3456
    file.thumbnail_xs = True
    file.thumbnail_s = True
    file.thumbnail_m = True
    file.thumbnail_l = True
    file.thumbnail_xl = True
    file.filename = "1847c84526574b0f9a15f258cf9a0de8.jpeg"
    file.created_by_id = admin_id
    db.session.add(file)

    instance_settings = InstanceSettings()
    instance_settings.instance_name = "My LocalCrag"
    instance_settings.copyright_owner = "Your name goes here"
    instance_settings.arrow_color = "#FFE016"
    instance_settings.arrow_text_color = "#000000"
    instance_settings.arrow_highlight_color = "#FF0000"
    instance_settings.arrow_highlight_text_color = "#FFFFFF"
    instance_settings.bar_chart_color = "rgb(213, 30, 38)"
    instance_settings.matomo_tracker_url = "https://matomo-example.localcrag.cloud/"
    instance_settings.matomo_site_id = 1
    instance_settings.gym_mode = False
    db.session.add(instance_settings)

    topo_image = TopoImage()
    topo_image.area_id = Area.get_id_by_slug("shark-attack")
    topo_image.file_id = File.query.filter_by(original_filename="Love it or leave it.JPG").first().id
    topo_image.created_by_id = admin_id
    topo_image.order_index = 0
    db.session.add(topo_image)

    topo_image = TopoImage()
    topo_image.area_id = Area.get_id_by_slug("shark-attack")
    topo_image.file_id = File.query.filter_by(original_filename="Hate it or love it.JPG").first().id
    topo_image.created_by_id = admin_id
    topo_image.order_index = 1
    db.session.add(topo_image)

    line_path = LinePath()
    line_path.line_id = Line.get_id_by_slug("super-spreader")
    line_path.topo_image_id = TopoImage.query.filter_by(order_index=0).first().id
    line_path.path = [
        63.0,
        65.32448061683445,
        45.857142857142854,
        43.90661811951168,
        39.57142857142858,
        26.665238809166848,
        39.714285714285715,
        16.170486185478687,
    ]
    line_path.created_by_id = admin_id
    line_path.order_index = 0
    line_path.order_index_for_line = 0
    db.session.add(line_path)

    line_path = LinePath()
    line_path.line_id = Line.get_id_by_slug("the-vessel")
    line_path.topo_image_id = TopoImage.query.filter_by(order_index=0).first().id
    line_path.path = [
        84.42857142857143,
        70.25058899121868,
        75.85714285714286,
        35.767830370529026,
        68.71428571428571,
        8.781323623902335,
    ]
    line_path.created_by_id = admin_id
    line_path.order_index = 1
    line_path.order_index_for_line = 0
    db.session.add(line_path)

    line_path = LinePath()
    line_path.line_id = Line.get_id_by_slug("super-spreader")
    line_path.topo_image_id = TopoImage.query.filter_by(order_index=1).first().id
    line_path.path = [
        57.71428571428571,
        59.04761904761905,
        57.57142857142858,
        39.23809523809524,
        45.714285714285715,
        27.42857142857143,
        38.714285714285715,
        15.42857142857143,
        41.14285714285714,
        2.4761904761904763,
    ]
    line_path.created_by_id = admin_id
    line_path.order_index = 1
    line_path.order_index_for_line = 1
    db.session.add(line_path)

    mapMarker = MapMarker()
    mapMarker.lat = 34.343434
    mapMarker.lng = 29.292929
    mapMarker.type = MapMarkerType.AREA
    mapMarker.area_id = Area.get_id_by_slug("shark-attack")
    db.session.add(mapMarker)

    menuPage = MenuPage()
    menuPage.title = "Legal Notice"
    menuPage.text = "<p>Legal notice text goes here.</p>"
    menuPage.created_by_id = admin_id
    db.session.add(menuPage)

    menuPage = MenuPage()
    menuPage.title = "Privacy Policy"
    menuPage.text = "<p>Privacy policy text goes here.</p>"
    menuPage.created_by_id = admin_id
    db.session.add(menuPage)

    menu_item = MenuItem()
    menu_item.type = MenuItemTypeEnum.MENU_PAGE
    menu_item.position = MenuItemPositionEnum.BOTTOM
    menu_item.order_index = 0
    menu_item.menu_page_id = menuPage.get_id_by_slug("legal-notice")
    menu_item.created_by_id = admin_id
    db.session.add(menu_item)

    menu_item = MenuItem()
    menu_item.type = MenuItemTypeEnum.MENU_PAGE
    menu_item.position = MenuItemPositionEnum.BOTTOM
    menu_item.order_index = 1
    menu_item.menu_page_id = menuPage.get_id_by_slug("privacy-policy")
    menu_item.created_by_id = admin_id
    db.session.add(menu_item)

    menu_item = MenuItem()
    menu_item.type = MenuItemTypeEnum.TOPO
    menu_item.position = MenuItemPositionEnum.TOP
    menu_item.order_index = 1
    menu_item.created_by_id = admin_id
    db.session.add(menu_item)

    menu_item = MenuItem()
    menu_item.type = MenuItemTypeEnum.URL
    menu_item.position = MenuItemPositionEnum.TOP
    menu_item.title = "Random URL"
    menu_item.url = "https://www.google.com"
    menu_item.order_index = 2
    menu_item.created_by_id = admin_id
    db.session.add(menu_item)

    menu_item = MenuItem()
    menu_item.type = MenuItemTypeEnum.URL
    menu_item.position = MenuItemPositionEnum.TOP
    menu_item.title = "Random URL 2"
    menu_item.url = "https://www.google.com"
    menu_item.order_index = 3
    menu_item.created_by_id = admin_id
    db.session.add(menu_item)

    menu_item = MenuItem()
    menu_item.type = MenuItemTypeEnum.NEWS
    menu_item.position = MenuItemPositionEnum.TOP
    menu_item.order_index = 0
    menu_item.created_by_id = admin_id
    db.session.add(menu_item)

    for secret in [False, True]:
        ranking = Ranking()
        ranking.user_id = admin_id
        ranking.top_10 = 22
        ranking.top_50 = 22
        ranking.type = LineTypeEnum.BOULDER
        ranking.scale = "FB"
        ranking.top_values = [22]
        ranking.total_count = 1
        ranking.rank_top_10 = 1
        ranking.rank_top_50 = 1
        ranking.rank_total_count = 1
        ranking.secret = secret
        db.session.add(ranking)

        ranking = Ranking()
        ranking.user_id = admin_id
        ranking.sector_id = Sector.get_id_by_slug("pampelmousse")
        ranking.top_10 = 22
        ranking.top_50 = 22
        ranking.type = LineTypeEnum.BOULDER
        ranking.scale = "FB"
        ranking.top_values = [22]
        ranking.total_count = 1
        ranking.rank_top_10 = 1
        ranking.rank_top_50 = 1
        ranking.rank_total_count = 1
        ranking.secret = secret
        db.session.add(ranking)

        ranking = Ranking()
        ranking.user_id = admin_id
        ranking.crag_id = Crag.get_id_by_slug("brione")
        ranking.top_10 = 22
        ranking.top_50 = 22
        ranking.type = LineTypeEnum.BOULDER
        ranking.scale = "FB"
        ranking.top_values = [22]
        ranking.total_count = 1
        ranking.rank_top_10 = 1
        ranking.rank_top_50 = 1
        ranking.rank_total_count = 1
        ranking.secret = secret
        db.session.add(ranking)

    line_tag = Tag()
    line_tag.object = Line.query.filter_by(slug="super-spreader").first()
    db.session.add(line_tag)

    crag_tag = Tag()
    crag_tag.object = Crag.query.filter_by(slug="brione").first()
    db.session.add(crag_tag)

    line_gallery_image = GalleryImage()
    line_gallery_image.file_id = File.query.filter_by(original_filename="Love it or leave it.JPG").first().id
    line_gallery_image.tags = [line_tag]
    line_gallery_image.created_by = User.query.filter_by(email="user@localcrag.invalid.org").first()
    db.session.add(line_gallery_image)

    crag_gallery_image = GalleryImage()
    crag_gallery_image.file_id = File.query.filter_by(original_filename="Hate it or love it.JPG").first().id
    crag_gallery_image.tags = [crag_tag]
    crag_gallery_image.created_by = User.query.filter_by(email="moderator@localcrag.invalid.org").first()
    db.session.add(crag_gallery_image)

    member_id = User.find_by_email("member@localcrag.invalid.org").id
    recent_search = RecentSearch()
    recent_search.user_id = member_id
    recent_search.object_type = "Line"
    recent_search.object_id = Line.get_id_by_slug("the-vessel")
    db.session.add(recent_search)

    recent_search = RecentSearch()
    recent_search.user_id = member_id
    recent_search.object_type = "Crag"
    recent_search.object_id = Crag.get_id_by_slug("brione")
    db.session.add(recent_search)

    db.session.commit()


@pytest.fixture(autouse=True)
def smtp_mock(mocker):
    """Patch util.email.smtplib.SMTP_SSL to avoid real SMTP calls.
    Provides the MagicMock so tests can assert call counts.
    """
    mock_SMTP_SSL = mocker.MagicMock(name="util.email.smtplib.SMTP_SSL")
    mocker.patch("util.email.smtplib.SMTP_SSL", new=mock_SMTP_SSL)
    return mock_SMTP_SSL
