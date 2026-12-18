from sqlalchemy import JSON, Column, ForeignKey, Integer

from database.database import Base


class StudioSnapshot(Base):
    """One editable tree per project, independent of the agent's output history."""

    __tablename__ = "studio_snapshots"

    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), primary_key=True)
    revision = Column(Integer, nullable=False)
    source_id = Column(Integer, ForeignKey("agent_outputs.id", ondelete="SET NULL"))
    files = Column(JSON, nullable=False)
