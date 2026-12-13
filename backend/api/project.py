from database.database import get_db
from dependencies.auth_dependency import get_current_user, get_owned_project
from fastapi import APIRouter, Depends, HTTPException
from models.agent_output import AgentOutput
from models.project import Project
from schemas.project_schema import ProjectCreate, ProjectResponse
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
    projects = (
        select(Project.__table__)
        .where(Project.user_id == current_user["user_id"])
        .order_by(Project.id.desc())
    )
    return db.execute(projects).mappings().all()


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
