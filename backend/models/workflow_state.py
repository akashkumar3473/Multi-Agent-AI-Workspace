"""Only the latest workflow's operational metadata, never prompts or replies."""

from database.database import Base
from sqlalchemy import JSON, BigInteger, Column, ForeignKey, Integer, String


class WorkflowState(Base):
    __tablename__ = "workflow_states"

    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), primary_key=True)
    run_token = Column(String(32))
    updated_at = Column(BigInteger, nullable=False)
    attempts = Column(JSON, nullable=False, default=dict)
    error_code = Column(String(64))
    retry_at = Column(String(40))
