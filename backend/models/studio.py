import json
import zlib

from sqlalchemy import JSON, Column, DateTime, ForeignKey, Integer, LargeBinary

from database.database import Base


class StudioSnapshot(Base):
    """One editable tree per project, independent of the agent's output history."""

    __tablename__ = "studio_snapshots"

    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), primary_key=True)
    revision = Column(Integer, nullable=False)
    source_id = Column(Integer, ForeignKey("agent_outputs.id", ondelete="SET NULL"))
    files = Column(JSON, nullable=False)


class StudioVersion(Base):
    """Compressed file trees with small, independently queryable history entries."""

    __tablename__ = "studio_versions"

    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), primary_key=True)
    revision = Column(Integer, primary_key=True)
    source_id = Column(Integer, ForeignKey("agent_outputs.id", ondelete="SET NULL"))
    created_at = Column(DateTime(timezone=True))
    file_count = Column(Integer, nullable=False)
    payload = Column(LargeBinary, nullable=False)

    @classmethod
    def capture(cls, project_id, revision, source_id, files, created_at=None):
        data = json.dumps(files, ensure_ascii=False, separators=(",", ":")).encode()
        return cls(
            project_id=project_id,
            revision=revision,
            source_id=source_id,
            created_at=created_at,
            file_count=len(files),
            payload=zlib.compress(data, level=1),
        )

    @property
    def files(self):
        return json.loads(zlib.decompress(self.payload))
