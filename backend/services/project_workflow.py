"""Shared generation and persistence rules for individual and complete runs."""

import json
import logging
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass
from functools import partial

from fastapi import HTTPException
from models.agent_output import AgentOutput
from models.project import Project
from models.workflow_checkpoint import WorkflowCheckpoint
from services import ai_provider, ai_quota
from services.ai_context import ai_scope
from services.coding_service import generate_coding_plan
from services.documentation_service import generate_documentation
from services.gemini_service import generate_architecture, generate_research
from services.testing_service import generate_test_plan
from services.workflow_progress import Run, recover_interrupted
from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class Stage:
    agent: str
    generate: Callable[..., str]
    requires: tuple[str, ...] = ()


STAGES = {
    "research": Stage("Research Agent", generate_research),
    "architecture": Stage("Architect Agent", generate_architecture),
    "coding": Stage("Coding Agent", generate_coding_plan, ("research", "architecture")),
    "testing": Stage("Testing Agent", generate_test_plan, ("coding",)),
    "documentation": Stage(
        "Documentation Agent", generate_documentation, ("architecture", "coding", "testing")
    ),
}


def project_brief(project: Project) -> str:
    return json.dumps(
        {"title": project.title, "description": project.description or ""}, ensure_ascii=False
    )


def latest_outputs(db: Session, project_id: int, steps: tuple[str, ...]) -> dict[str, str]:
    if not steps:
        return {}
    names = {STAGES[step].agent: step for step in steps}
    latest_ids = (
        select(func.max(AgentOutput.id))
        .where(
            AgentOutput.project_id == project_id,
            AgentOutput.agent_name.in_(names.keys()),
            AgentOutput.output.is_not(None),
        )
        .group_by(AgentOutput.agent_name)
    )
    rows = db.execute(
        select(AgentOutput.agent_name, AgentOutput.output).where(AgentOutput.id.in_(latest_ids))
    )
    return {names[name]: text for name, text in rows if text.strip()}


def generate(step: str, brief: str, outputs: dict[str, str]) -> str:
    stage = STAGES[step]
    for required in stage.requires:
        if required not in outputs:
            raise HTTPException(400, f"Run {STAGES[required].agent} first")

    # Bound repeated context without changing the original stored artifacts.
    def excerpt(text: str, limit: int) -> str:
        if len(text) <= limit:
            return text
        return text[: limit * 3 // 4] + "\n[excerpt omitted]\n" + text[-limit // 4 :]

    context = [
        excerpt(outputs[name], 32000 if name == "coding" else 10000) for name in stage.requires
    ]
    return stage.generate(brief, *context)


def save_output(db: Session, project_id: int, step: str, text: str) -> None:
    db.add(AgentOutput(project_id=project_id, agent_name=STAGES[step].agent, output=text))


def run_stage(db: Session, project: Project, step: str) -> None:
    project_id, owner, brief = project.id, project.user_id, project_brief(project)
    if project.status == "Running":
        raise HTTPException(409, "Workflow already running")
    outputs = latest_outputs(db, project_id, STAGES[step].requires)
    db.close()
    text = generate(step, brief, outputs)

    # Don't attach a late result if the project disappeared during generation.
    status = db.execute(
        select(Project.status)
        .where(Project.id == project_id, Project.user_id == owner)
        .with_for_update()
    ).first()
    if status is None:
        raise HTTPException(404, "Project not found")
    if status[0] == "Running":
        raise HTTPException(409, "Workflow already running")
    save_output(db, project_id, step, text)
    db.commit()


def next_step(outputs: dict[str, str]) -> str:
    if not ("research" in outputs or "architecture" in outputs):
        return "Research + Architecture"
    return next((step.title() for step in STAGES if step not in outputs), "Documentation")


def run_project(db: Session, project: Project) -> dict[str, str]:
    if project.status == "Running" and not recover_interrupted(db, project.user_id, project.id):
        raise HTTPException(409, "Workflow already running")
    # A rejected start must not replace the last run's status or mark stages failed.
    ai_provider.require_providers()
    project_id, owner, brief = project.id, project.user_id, project_brief(project)
    ai_quota.check_available(db, owner)
    target = update(Project).where(Project.id == project_id, Project.user_id == owner)
    # Claim the project atomically before loading this attempt's private results.
    resume = project.status == "Failed"
    claim = target.where(Project.status == project.status)
    if db.execute(claim.values(status="Running")).rowcount != 1:
        db.rollback()
        raise HTTPException(409, "Workflow already running")

    checkpoint = WorkflowCheckpoint
    belongs = checkpoint.project_id == project_id
    if resume:
        outputs = dict(db.execute(select(checkpoint.step, checkpoint.output).where(belongs)).all())
    else:
        db.execute(delete(checkpoint).where(belongs))
        outputs = {}
    run = Run.start(db, project_id, outputs)
    active = target.where(Project.status == "Running")
    db.execute(active.values(workflow_step=next_step(outputs)))
    db.commit()

    def execute(step: str, inputs: dict[str, str]):
        # ThreadPoolExecutor workers do not inherit FastAPI's request context.
        with ai_scope(owner, partial(run.report, step)):
            return generate(step, brief, inputs)

    def record(step: str, text: str):
        run.touch(db)
        outputs[step] = text
        db.add(checkpoint(project_id=project_id, step=step, output=text))
        if db.execute(active.values(workflow_step=next_step(outputs))).rowcount != 1:
            raise HTTPException(409, "Workflow no longer active")
        # Commit before the next provider call and release the database connection.
        db.commit()

    try:
        opening = [s for s in ("research", "architecture") if s not in outputs]
        if len(opening) == 2:
            # Workers never share the SQLAlchemy session. Save the successful sibling
            # even if the other agent failed first.
            failed = []
            with ThreadPoolExecutor(max_workers=2) as pool:
                futures = {pool.submit(execute, s, {}): s for s in opening}
                for future in as_completed(futures):
                    if future.exception() is not None:
                        failed.append(future)
                    else:
                        record(futures[future], future.result())
            if failed:
                failed[0].result()  # Re-raise after all successful steps have been saved.

        for step in STAGES:
            if step not in outputs:
                record(step, execute(step, outputs))

        # Publish a complete set in one transaction. Never discard a previous run.
        if not run.finish(db):
            raise HTTPException(409, "This workflow is no longer active. Refresh the project.")
        if db.execute(active.values(status="Completed", workflow_step="Completed")).rowcount != 1:
            raise HTTPException(404, "Project no longer available")
        for step in STAGES:
            save_output(db, project_id, step, outputs[step])
        db.execute(delete(checkpoint).where(belongs))
        db.commit()
        return outputs
    except Exception as error:
        db.rollback()
        if run.finish(db, error):
            db.execute(active.values(status="Failed"))
        db.commit()
        expected = (ai_provider.ProviderError, ai_quota.QuotaExceeded, HTTPException, SQLAlchemyError)
        if isinstance(error, expected):
            raise
        logger.error("Workflow stopped (%s)", type(error).__name__)
        raise HTTPException(500, "Workflow stopped. Check saved progress before retrying.") from None
