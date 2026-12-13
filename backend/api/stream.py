"""Expose the saved workflow state over the existing event stream."""

import asyncio
import json
import time

from database.database import SessionLocal, get_db
from dependencies.auth_dependency import get_current_user, get_owned_project
from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from models.project import Project
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

router = APIRouter(prefix="/stream", tags=["Live Workflow"])
STAGES = ("Research", "Architecture", "Coding", "Testing", "Documentation")


def snapshot(project_id: int, user_id: int):
    with SessionLocal() as db:
        return (
            db.query(Project.status, Project.workflow_step)
            .filter(Project.id == project_id, Project.user_id == user_id)
            .first()
        )


def stage_events(status: str, step: str):
    if status == "Running" and step == "Research + Architecture":
        return [(agent, "running") for agent in STAGES[:2]]
    if status == "Completed":
        return [(agent, "completed") for agent in STAGES]
    if status != "Running" or step not in STAGES:
        return []
    return [(name, "completed") for name in STAGES[: STAGES.index(step)]] + [(step, "running")]


def event(**data: str) -> str:
    return f"data: {json.dumps(data)}\n\n"


@router.get("/{project_id}")
def stream_workflow(
    project: Project = Depends(get_owned_project),
    current_user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    project_id, user_id = project.id, project.user_id
    initial = project.status, project.workflow_step
    db.close()  # Never hold a connection open for the lifetime of the stream.

    async def generate():
        previous = set()
        state = initial
        # Allow subscribers to connect just before the workflow POST commits.
        for attempt in range(600):
            if state is None or time.time() >= current_user["exp"]:
                yield event(workflow="unavailable")
                return
            status, step = state
            changes = stage_events(status, step)
            for agent, progress in changes:
                if (agent, progress) not in previous:
                    yield event(agent=agent, status=progress)
            previous = set(changes)
            if status in ("Completed", "Failed") or (status != "Running" and attempt >= 5):
                yield event(workflow=(status or "pending").lower())
                return
            if attempt % 15 == 0:
                yield ": keepalive\n\n"
            await asyncio.sleep(1)
            state = await run_in_threadpool(snapshot, project_id, user_id)
        yield event(workflow="timeout")

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )
