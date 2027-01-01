"""
Remove gallery tags whose target was deleted before the cascade listeners existed.

The rules are the ones of the listeners in ``models/gallery_image.py``. They are written here again with plain
table constructs, so the migration does not depend on the models of a later revision.
"""

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

ROCK_EXPLORER_TAG_TYPE = "RockExplorerFeature"

# Tag object type -> table of its target. These are all types a tag can have.
TAG_TARGET_TABLES = {
    "Line": "lines",
    "Area": "areas",
    "Sector": "sectors",
    "Crag": "crags",
    "User": "users",
    ROCK_EXPLORER_TAG_TYPE: "rock_explorer_features",
}

_tags = sa.table(
    "tags",
    sa.column("id", UUID(as_uuid=True)),
    sa.column("object_type", sa.Unicode()),
    sa.column("object_id", UUID(as_uuid=True)),
)
_gallery_image_tags = sa.table(
    "gallery_image_tags",
    sa.column("tag_id", UUID(as_uuid=True)),
    sa.column("gallery_image_id", UUID(as_uuid=True)),
)
_rock_explorer_feature_tags = sa.table(
    "rock_explorer_feature_tags",
    sa.column("tag_id", UUID(as_uuid=True)),
)
_gallery_images = sa.table("gallery_images", sa.column("id", UUID(as_uuid=True)))


def _dangling_tag_ids(connection, object_type: str) -> list:
    target = sa.table(TAG_TARGET_TABLES[object_type], sa.column("id", UUID(as_uuid=True)))
    return list(
        connection.execute(
            sa.select(_tags.c.id).where(
                _tags.c.object_type == object_type,
                ~sa.exists().where(target.c.id == _tags.c.object_id),
            )
        ).scalars()
    )


def _image_ids_of_tags(connection, tag_ids: list) -> list:
    if not tag_ids:
        return []
    return list(
        connection.execute(
            sa.select(_gallery_image_tags.c.gallery_image_id)
            .where(_gallery_image_tags.c.tag_id.in_(tag_ids))
            .distinct()
        ).scalars()
    )


def remove_dangling_gallery_tags(connection) -> dict[str, int]:
    """
    Delete the tags that point at a deleted object, their links and the gallery images they leave behind.

    - A gallery image that has no tag left is deleted: no gallery lists an untagged image.
    - A gallery image of a deleted rock explorer feature is deleted unless another rock explorer feature
      still uses it, even if it has further tags. Such an image is for members only, and without its
      feature tag it would turn up in the public galleries.

    File rows are not touched. The file of a deleted image is unreferenced afterwards and removed by the
    daily cleanup of unattached files. Does not commit. Returns how many rows of each kind were removed.
    """
    counts = {f"tags_{object_type}": 0 for object_type in TAG_TARGET_TABLES}
    counts.update(
        {
            "gallery_image_tags": 0,
            "rock_explorer_feature_tags": 0,
            "gallery_images_untagged": 0,
            "gallery_images_rock_explorer": 0,
        }
    )

    dangling = {object_type: _dangling_tag_ids(connection, object_type) for object_type in TAG_TARGET_TABLES}
    tag_ids = [tag_id for ids in dangling.values() for tag_id in ids]
    if not tag_ids:
        return counts
    for object_type, ids in dangling.items():
        counts[f"tags_{object_type}"] = len(ids)

    image_ids = _image_ids_of_tags(connection, tag_ids)
    feature_image_ids = _image_ids_of_tags(connection, dangling[ROCK_EXPLORER_TAG_TYPE])

    counts["gallery_image_tags"] = connection.execute(
        sa.delete(_gallery_image_tags).where(_gallery_image_tags.c.tag_id.in_(tag_ids))
    ).rowcount
    counts["rock_explorer_feature_tags"] = connection.execute(
        sa.delete(_rock_explorer_feature_tags).where(_rock_explorer_feature_tags.c.tag_id.in_(tag_ids))
    ).rowcount
    connection.execute(sa.delete(_tags).where(_tags.c.id.in_(tag_ids)))

    if feature_image_ids:
        still_used = (
            sa.exists()
            .where(_gallery_image_tags.c.gallery_image_id == _gallery_images.c.id)
            .where(_gallery_image_tags.c.tag_id == _tags.c.id)
            .where(_tags.c.object_type == ROCK_EXPLORER_TAG_TYPE)
        )
        doomed = list(
            connection.execute(
                sa.select(_gallery_images.c.id).where(_gallery_images.c.id.in_(feature_image_ids), ~still_used)
            ).scalars()
        )
        if doomed:
            counts["gallery_image_tags"] += connection.execute(
                sa.delete(_gallery_image_tags).where(_gallery_image_tags.c.gallery_image_id.in_(doomed))
            ).rowcount
            counts["gallery_images_rock_explorer"] = connection.execute(
                sa.delete(_gallery_images).where(_gallery_images.c.id.in_(doomed))
            ).rowcount

    if image_ids:
        counts["gallery_images_untagged"] = connection.execute(
            sa.delete(_gallery_images).where(
                _gallery_images.c.id.in_(image_ids),
                ~sa.exists().where(_gallery_image_tags.c.gallery_image_id == _gallery_images.c.id),
            )
        ).rowcount
    return counts
