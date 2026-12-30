from sqlalchemy import Table, delete, select
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.event import listens_for
from sqlalchemy.orm import Mapped, mapped_column, relationship

from extensions import db
from models.base_entity import BaseEntity
from models.file import File
from models.rock_explorer_feature import RockExplorerFeature
from models.tag import Tag

gallery_image_tags = Table(
    "gallery_image_tags",
    db.metadata,
    db.Column("tag_id", db.ForeignKey("tags.id")),
    db.Column("gallery_image_id", db.ForeignKey("gallery_images.id")),
)


class GalleryImage(BaseEntity):
    __tablename__ = "gallery_images"

    file_id: Mapped[UUID] = mapped_column(db.ForeignKey("files.id"), primary_key=True)
    file: Mapped[File] = relationship("File")
    description = db.Column(db.Text, nullable=True)
    lat = db.Column(db.Float, nullable=True)
    lng = db.Column(db.Float, nullable=True)
    tags = db.relationship(Tag, secondary=gallery_image_tags)


@listens_for(RockExplorerFeature, "before_delete")
def cascade_delete_rock_explorer_feature_gallery(mapper, connection, target):
    """
    Delete the gallery tag of a rock explorer feature that is being deleted, and its gallery images.

    An image survives only while another rock explorer feature still uses it, which is the case for a
    cloned draft. Any other image is deleted even if it has further tags: a rock explorer image is
    for members only, and without its feature tag it would turn up in the public galleries. The file
    row is then unreferenced and removed by the daily cleanup of unattached files.
    """
    tag_ids = (
        connection.execute(select(Tag.id).where(Tag.object_type == "RockExplorerFeature", Tag.object_id == target.id))
        .scalars()
        .all()
    )
    if not tag_ids:
        return
    image_ids = (
        connection.execute(
            select(gallery_image_tags.c.gallery_image_id).where(gallery_image_tags.c.tag_id.in_(tag_ids))
        )
        .scalars()
        .all()
    )
    connection.execute(delete(gallery_image_tags).where(gallery_image_tags.c.tag_id.in_(tag_ids)))
    connection.execute(delete(Tag).where(Tag.id.in_(tag_ids)))
    if not image_ids:
        return
    still_used = (
        select(gallery_image_tags.c.gallery_image_id)
        .join(Tag, gallery_image_tags.c.tag_id == Tag.id)
        .where(Tag.object_type == "RockExplorerFeature")
    )
    doomed = (
        connection.execute(
            select(GalleryImage.id).where(GalleryImage.id.in_(image_ids), ~GalleryImage.id.in_(still_used))
        )
        .scalars()
        .all()
    )
    if doomed:
        connection.execute(delete(gallery_image_tags).where(gallery_image_tags.c.gallery_image_id.in_(doomed)))
        connection.execute(delete(GalleryImage).where(GalleryImage.id.in_(doomed)))
