from sqlalchemy import JSON, Column, DateTime, ForeignKey, Integer, String

from database.database import Base


class Publication(Base):
    """A single public, frozen browser bundle independent of ongoing edits."""

    __tablename__ = "studio_publications"

    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), primary_key=True)
    slug = Column(String(32), nullable=False, unique=True)
    revision = Column(Integer, nullable=False)
    source_id = Column(Integer)
    published_at = Column(DateTime, nullable=False)
    bundle = Column(JSON, nullable=False)
