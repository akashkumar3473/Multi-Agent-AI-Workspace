from database.database import get_db
from dependencies.auth_dependency import get_current_user, get_owned_project
from fastapi import APIRouter, Depends, HTTPException
from models.agent_output import AgentOutput
from models.project import Project
from models.workflow_checkpoint import WorkflowCheckpoint
from models.workflow_state import WorkflowState
from schemas.project_schema import ProjectCreate, ProjectResponse
from services.project_workflow import STAGES
from services.workflow_progress import recover_interrupted, stale_deadline
from sqlalchemy import select
from sqlalchemy.orm import Session

router = APIRouter()


@router.post("/create")
def create_project(
    project: ProjectCreate,
    db: Session = Depends(get_db),
    current_user: dict = Depends(get_current_user),
):
    new_project = Project(
        user_id=current_user["user_id"],
        title=project.title,
        description=project.description,
        status="Pending",
        workflow_step="Pending",
    )
    db.add(new_project)
    db.flush()
    project_id = new_project.id
    db.commit()
    return {"message": "Project Created", "project_id": project_id}


@router.get("/all", response_model=list[ProjectResponse])
def get_projects(
    db: Session = Depends(get_db),
    current_user: dict = Depends(get_current_user),
):
    owner = current_user["user_id"]
    projects = (
        select(
            Project.__table__, WorkflowState.attempts, WorkflowState.error_code,
            WorkflowState.retry_at, WorkflowState.updated_at,
        )
        .outerjoin(WorkflowState, WorkflowState.project_id == Project.id)
        .where(Project.user_id == owner)
        .order_by(Project.id.desc())
    )
    rows = db.execute(projects).mappings().all()
    cutoff = stale_deadline()
    stale = any(
        row.status == "Running" and row.updated_at is not None and row.updated_at <= cutoff
        for row in rows
    )
    if stale and recover_interrupted(db, owner):
        rows = db.execute(projects).mappings().all()
    # Only fetch step names for the signed-in user, never draft contents or one query per project.
    saved: dict[int, set[str]] = {}
    if any(row.status in ("Running", "Failed") for row in rows):
        steps = (
            select(WorkflowCheckpoint.project_id, WorkflowCheckpoint.step)
            .join(Project)
            .where(Project.user_id == current_user["user_id"])
        )
        for project_id, step in db.execute(steps):
            saved.setdefault(project_id, set()).add(step)
    return [
        {
            **row,
            "checkpoint_steps": [s.title() for s in STAGES if s in saved.get(row.id, ())],
            "attempts": [
                {"step": step.title(), **row.attempts[step]}
                for step in STAGES if step in (row.attempts or {})
            ],
        }
        for row in rows
    ]


@router.delete("/delete/{project_id}")
def delete_project(
    project: Project = Depends(get_owned_project),
    db: Session = Depends(get_db),
):
    if project.status == "Running":
        raise HTTPException(status_code=409, detail="Wait for the workflow to finish")
    db.query(AgentOutput).filter(AgentOutput.project_id == project.id).delete()
    db.delete(project)
    db.commit()
    return {"message": "Project and associated outputs deleted successfully"}
