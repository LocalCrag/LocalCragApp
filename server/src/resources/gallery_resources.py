from flask import jsonify, request
from flask.views import MethodView
from sqlalchemy import and_, select
from sqlalchemy.orm import joinedload, selectinload
from webargs.flaskparser import parser

from error_handling.http_exceptions.bad_request import BadRequest
from error_handling.http_exceptions.forbidden import Forbidden
from error_handling.http_exceptions.not_found import NotFound
from error_handling.http_exceptions.unauthorized import Unauthorized
from extensions import db
from marshmallow_schemas.gallery_image_schema import (
    gallery_image_schema,
    paginated_gallery_images_schema,
)
from marshmallow_schemas.tag_schema import tag_schema
from messages.messages import ResponseMessage
from models.area import Area
from models.crag import Crag
from models.file import File
from models.gallery_image import GalleryImage
from models.line import Line
from models.rock_explorer_feature import RockExplorerFeature
from models.sector import Sector
from models.tag import Tag, get_child_tags
from models.user import User
from util.auth_session import (
    get_session_claims,
    get_session_identity,
    session_required,
    verify_session_in_request,
)
from util.pagination import pagination_args
from util.rate_limit import limit_by_account
from util.rock_explorer import (
    assert_can_change_published_feature,
    assert_can_view_feature,
    rock_explorer_gallery_image_ids_subquery,
)
from util.secret_service import SecretService
from util.security_util import check_secret_spot_permission, current_user_is_member
from util.suggestions import optional_request_user
from util.tag_object_prefetch import prefetch_tag_objects
from util.tags import hidden_tag_ids_subquery, set_tags, tag_target_visible
from util.upload_quota import is_exempt_from_upload_limits
from webargs_schemas.gallery_image_args import (
    gallery_image_post_args,
    gallery_image_put_args,
)

# Gallery images one account may create per hour. Moderators and admins are exempt.
GALLERY_POST_BUCKET = "gallery-post"
GALLERY_POSTS_PER_HOUR = 20


def set_image_tags(image, tag_data):
    set_tags(image, tag_data, attribute="tags")


def _dump_gallery_image(image, user, payload=None):
    """Dump a gallery image without tags of drafts or rejected content the user may not see.

    This covers topo drafts and rock explorer drafts, see :func:`util.tags.tag_target_visible`.
    """
    if payload is None:
        payload = gallery_image_schema.dump(image)
    payload["tags"] = tag_schema.dump([tag for tag in image.tags if tag_target_visible(tag, user)])
    return payload


def _with_hidden_rock_explorer_tags(tag_data, image, user):
    """
    Add the image's rock explorer tags the user may not see to the submitted tags.

    The editor was never shown these tags, so their client cannot send them back. Without this, a
    moderator editing an image would silently unlink it from another member's draft.
    """
    hidden = [
        {"objectType": tag.object_type, "objectId": tag.object_id}
        for tag in image.tags
        if tag.object_type == "RockExplorerFeature" and not tag_target_visible(tag, user)
    ]
    return list(tag_data or []) + hidden


def _assert_can_view_rock_explorer_tag_targets(tag_data, user, current_tags=()) -> None:
    """
    Reject new gallery tags pointing at rock explorer features the caller may not change: other users'
    drafts, and published features for non-moderators. Tags the image already has are kept.
    """
    current = {str(tag.object_id) for tag in current_tags if tag.object_type == "RockExplorerFeature"}
    for tag in tag_data or []:
        if tag.get("objectType") != "RockExplorerFeature" or str(tag.get("objectId")) in current:
            continue
        feature = RockExplorerFeature.find_by_id(tag["objectId"])
        assert_can_view_feature(feature, user)
        assert_can_change_published_feature(feature, user)


def _assert_can_use_file(file_id, user) -> None:
    """
    The gallery file must be an uploaded image. Moderators may use any image, everyone else only
    images they uploaded, so a known file id of someone else's upload cannot be put in the gallery.
    """
    file = db.session.get(File, file_id)
    if file is None:
        raise NotFound()
    if not file.width or not file.height:
        raise BadRequest("The gallery file must be an image.")
    if is_exempt_from_upload_limits(user):
        return
    if file.created_by_id is None or file.created_by_id != user.id:
        raise Forbidden(ResponseMessage.FORBIDDEN.value)


class GetGalleryImages(MethodView):

    def get(self):
        verify_session_in_request(optional=True)
        user = optional_request_user()
        hidden_tags = hidden_tag_ids_subquery(user)

        tag_object_type = request.args.get("tag-object-type")
        tag_object_slug = request.args.get("tag-object-slug")
        page, per_page = pagination_args(default_per_page=10)

        tag_object_id = None
        if tag_object_type == "RockExplorerFeature":
            if not current_user_is_member():
                raise Unauthorized(ResponseMessage.UNAUTHORIZED.value)
            tag_object_id = request.args.get("tag-object-id")
            if not tag_object_id:
                raise BadRequest("tag-object-id is required for rock explorer tag listings.")
            feature = RockExplorerFeature.find_by_id(tag_object_id)
            assert_can_view_feature(feature, User.find_by_email(get_session_identity()))
        elif tag_object_type and tag_object_slug:
            # Get the object_id for the slug based on object type
            tag_object_model = None
            if tag_object_type == "Line":
                tag_object_model = Line
            if tag_object_type == "User":
                tag_object_model = User
            if tag_object_type == "Area":
                tag_object_model = Area
            if tag_object_type == "Sector":
                tag_object_model = Sector
            if tag_object_type == "Crag":
                tag_object_model = Crag
            tag_object = tag_object_model.find_by_slug(tag_object_slug)
            if tag_object_type != "User":
                # A secret spot answers like a slug that does not exist.
                check_secret_spot_permission(tag_object)
            tag_object_id = tag_object.id

        if tag_object_id is not None:
            # Get the tag and all child tags (even if the parent tag does not actually exist yet)
            tag = Tag.query.filter_by(object_type=tag_object_type, object_id=tag_object_id).first()
            tags = get_child_tags(tag_object_type, tag_object_id)
            if tag:
                tags.append(tag)

            # Get all images that have at least one of the tags the user may see
            images_query = (
                select(GalleryImage)
                .join(GalleryImage.tags)
                .filter(GalleryImage.tags.any(and_(Tag.id.in_([t.id for t in tags]), ~Tag.id.in_(hidden_tags))))
                .order_by(GalleryImage.time_created.desc())
                .distinct()
            )
        else:
            # Images whose only tags point at content the user may not see are left out.
            images_query = (
                select(GalleryImage)
                .join(GalleryImage.tags)
                .filter(GalleryImage.tags.any(~Tag.id.in_(hidden_tags)))
                .order_by(GalleryImage.time_created.desc())
                .distinct()
            )

        if not SecretService.can_view_secrets():
            secret_images_subquery = SecretService.secret_gallery_image_ids_subquery()
            images_query = images_query.filter(~GalleryImage.id.in_(secret_images_subquery))

        # Region (unfiltered) gallery never includes rock explorer images.
        # Explicit RockExplorerFeature tag listings keep them for members.
        if tag_object_id is None or not current_user_is_member():
            images_query = images_query.filter(~GalleryImage.id.in_(rock_explorer_gallery_image_ids_subquery()))

        images_query = images_query.options(
            joinedload(GalleryImage.file),
            joinedload(GalleryImage.created_by),
            selectinload(GalleryImage.tags),
        )

        paginated_images = db.paginate(images_query, page=page, per_page=per_page)
        all_tags = [tag for image in paginated_images.items for tag in image.tags]
        prefetch_tag_objects(all_tags)
        payload = paginated_gallery_images_schema.dump(paginated_images)
        for image, item in zip(paginated_images.items, payload["items"]):
            _dump_gallery_image(image, user, item)
        return jsonify(payload), 200


class CreateGalleryImage(MethodView):

    @session_required()
    def post(self):
        gallery_image_data = parser.parse(gallery_image_post_args, request)
        created_by = User.find_by_email(get_session_identity())
        _assert_can_use_file(gallery_image_data["fileId"], created_by)
        _assert_can_view_rock_explorer_tag_targets(gallery_image_data["tags"], created_by)
        if not is_exempt_from_upload_limits(created_by):
            limit_by_account(GALLERY_POST_BUCKET, str(created_by.id), GALLERY_POSTS_PER_HOUR, 60 * 60)
        image = GalleryImage()
        image.file_id = gallery_image_data["fileId"]
        image.description = gallery_image_data.get("description") or None
        lat = gallery_image_data.get("lat")
        lng = gallery_image_data.get("lng")
        if (lat is None) != (lng is None):
            raise BadRequest("lat and lng must both be set or both be null.")
        image.lat = lat
        image.lng = lng
        set_image_tags(image, gallery_image_data["tags"])

        db.session.add(image)
        db.session.commit()

        return jsonify(_dump_gallery_image(image, created_by)), 201


class UpdateGalleryImage(MethodView):

    @session_required()
    def put(self, image_id):
        image = GalleryImage.find_by_id(image_id)
        image_data = parser.parse(gallery_image_put_args, request)

        user = User.find_by_email(get_session_identity())
        is_owner = image.created_by_id == user.id
        is_moderator = get_session_claims()["moderator"]

        if not is_owner and not is_moderator:
            raise Unauthorized("You are not allowed to update this image.")

        _assert_can_view_rock_explorer_tag_targets(image_data["tags"], user, image.tags)
        set_image_tags(image, _with_hidden_rock_explorer_tags(image_data["tags"], image, user))

        image.description = image_data["description"] or None

        lat = image_data["lat"]
        lng = image_data["lng"]
        if (lat is None) != (lng is None):
            raise BadRequest("lat and lng must both be set or both be null.")
        image.lat = lat
        image.lng = lng

        db.session.add(image)
        db.session.commit()
        db.session.refresh(image)

        return jsonify(_dump_gallery_image(image, user)), 200


class DeleteGalleryImage(MethodView):

    @session_required()
    def delete(self, image_id):
        image = GalleryImage.find_by_id(image_id)

        is_owner = image.created_by_id == User.find_by_email(get_session_identity()).id
        is_moderator = get_session_claims()["moderator"]

        if not is_owner and not is_moderator:
            raise Unauthorized("You are not allowed to delete this image.")

        db.session.delete(image)
        db.session.commit()
        return jsonify(None), 204
