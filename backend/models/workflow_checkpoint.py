"""Private intermediate results for a single unfinished workflow per project."""

from database.database import Base
from sqlalchemy import Column, ForeignKey, Integer, String, Text


class WorkflowCheckpoint(Base):
    __tablename__ = "workflow_checkpoints"

    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), primary_key=True)
    step = Column(String, primary_key=True)
    output = Column(Text, nullable=False)
