"""Persist progress in short transactions and fence off interrupted workers."""

import time
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from uuid import uuid4

from fastapi import HTTPException
from models.project import Project
from models.workflow_state import WorkflowState
from services.ai_provider import ProviderError
from services.ai_quota import QuotaExceeded
from sqlalchemy import literal, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.orm import Session

# A single provider call has a 30s read timeout. Every new attempt, retry
# and checkpoint refreshes this lease, even for workflows lasting many minutes.
STALE_AFTER = 600


def track_legacy_runs(db: Session) -> None:
    """Give in-flight pre-upgrade runs a grace period before recovering them."""
    insert = sqlite_insert if db.get_bind().dialect.name == "sqlite" else pg_insert
    missing = (
        select(Project.id, literal("legacy"), literal(int(time.time())))
        .outerjoin(WorkflowState, WorkflowState.project_id == Project.id)
        .where(Project.status == "Running", WorkflowState.project_id.is_(None))
    )
    db.execute(
        insert(WorkflowState)
        .from_select(["project_id", "run_token", "updated_at"], missing)
        .on_conflict_do_nothing(index_elements=[WorkflowState.project_id])
    )


def stale_deadline() -> int:
    return int(time.time()) - STALE_AFTER


def retry_time(seconds: float | None) -> str | None:
    if not seconds:
        return None
    return (datetime.now(timezone.utc) + timedelta(seconds=seconds)).isoformat()


def failure_details(error: Exception) -> tuple[str, str | None]:
    if isinstance(error, QuotaExceeded):
        return "ai_quota_exceeded", retry_time(error.retry_after)
    if isinstance(error, ProviderError):
        return error.code, retry_time(error.retry_after)
    return "workflow_failed", None


@dataclass(frozen=True)
class Run:
    project_id: int
    token: str

    @classmethod
    def start(cls, db: Session, project_id: int, saved: dict[str, str]):
        # The caller has atomically claimed the project in this transaction.
        state = db.get(WorkflowState, project_id)
        if state is None:
            state = WorkflowState(project_id=project_id)
            db.add(state)
        state.run_token = uuid4().hex
        state.updated_at = int(time.time())
        state.error_code = state.retry_at = None
        state.attempts = {
            step: info for step, info in (state.attempts or {}).items() if step in saved
        }
        return cls(project_id, state.run_token)

    def _update(self):
        return (
            update(WorkflowState)
            .where(WorkflowState.project_id == self.project_id, WorkflowState.run_token == self.token)
            .values(updated_at=int(time.time()))
        )

    def touch(self, db: Session) -> None:
        if db.execute(self._update()).rowcount != 1:
            raise HTTPException(409, "This workflow is no longer active. Refresh the project.")

    def report(
        self, step: str, db: Session, provider: str, retries: int, delay: float | None
    ) -> None:
        # Lock the state before reading its JSON. Parallel agents can otherwise
        # overwrite one another's progress. No session crosses a worker boundary.
        self.touch(db)
        state = db.get(WorkflowState, self.project_id)
        info = {"provider": provider, "retries": retries, "retry_at": retry_time(delay)}
        state.attempts = {**state.attempts, step: info}

    def finish(self, db: Session, error: Exception | None = None) -> bool:
        code, retry_at = failure_details(error) if error else (None, None)
        return db.execute(
            self._update().values(run_token=None, error_code=code, retry_at=retry_at)
        ).rowcount == 1


def recover_interrupted(db: Session, user_id: int, project_id: int | None = None) -> bool:
    """On the next status check, release abandoned runs and keep their checkpoints."""
    cutoff = stale_deadline()
    owned = select(Project.id).where(Project.user_id == user_id, Project.status == "Running")
    if project_id is not None:
        owned = owned.where(Project.id == project_id)
    stale = (
        WorkflowState.project_id.in_(owned),
        WorkflowState.run_token.is_not(None),
        WorkflowState.updated_at <= cutoff,
    )
    # Avoid taking a write lock for normal reads. Recheck the deadline in
    # the UPDATE so an agent making progress during this read is never reset.
    if db.scalar(select(WorkflowState.project_id).where(*stale).limit(1)) is None:
        return False
    ids = db.scalars(
        update(WorkflowState)
        .where(*stale)
        .values(run_token=None, error_code="workflow_interrupted", retry_at=None)
        .returning(WorkflowState.project_id)
        .execution_options(synchronize_session=False)
    ).all()
    if ids:
        db.execute(
            update(Project)
            .where(Project.id.in_(ids), Project.user_id == user_id, Project.status == "Running")
            .values(status="Failed")
        )
    db.commit()
    return bool(ids)
