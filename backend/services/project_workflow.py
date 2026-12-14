"""Shared generation and persistence rules for individual and complete runs."""

import json
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass

from fastapi import HTTPException
from models.agent_output import AgentOutput
from models.project import Project
from services import ai_provider
from services.coding_service import generate_coding_plan
from services.documentation_service import generate_documentation
from services.gemini_service import generate_architecture, generate_research
from services.testing_service import generate_test_plan
from sqlalchemy import func, or_, select, update
from sqlalchemy.orm import Session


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


def run_project(db: Session, project: Project) -> dict[str, str]:
    if project.status == "Running":
        raise HTTPException(409, "Workflow already running")
    # Missing credentials must not replace the last run's status or mark stages failed.
    ai_provider.require_providers()
    project_id, owner, brief = project.id, project.user_id, project_brief(project)
    target = update(Project).where(Project.id == project_id, Project.user_id == owner)
    claim = target.where(or_(Project.status != "Running", Project.status.is_(None)))
    if (
        db.execute(claim.values(status="Running", workflow_step="Research + Architecture")).rowcount
        != 1
    ):
        db.rollback()
        raise HTTPException(409, "Workflow already running")
    db.commit()

    outputs: dict[str, str] = {}
    active = target.where(Project.status == "Running")
    try:
        # Only these two stages depend solely on the brief. Neither uses the session.
        with ThreadPoolExecutor(max_workers=1) as pool:
            architecture = pool.submit(generate, "architecture", brief, {})
            outputs["research"] = generate("research", brief, {})
            outputs["architecture"] = architecture.result()
        for step in ("coding", "testing", "documentation"):
            if db.execute(active.values(workflow_step=step.title())).rowcount != 1:
                raise HTTPException(404, "Project no longer available")
            db.commit()
            outputs[step] = generate(step, brief, outputs)

        # Publish a complete set in one transaction. Never discard a previous run.
        if db.execute(active.values(status="Completed", workflow_step="Completed")).rowcount != 1:
            raise HTTPException(404, "Project no longer available")
        for step, text in outputs.items():
            save_output(db, project_id, step, text)
        db.commit()
        return outputs
    except Exception:
        db.rollback()
        db.execute(active.values(status="Failed"))
        db.commit()
        raise
