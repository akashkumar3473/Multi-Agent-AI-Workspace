from database.database import get_db
from dependencies.auth_dependency import get_owned_project
from fastapi import APIRouter, Depends
from models.project import Project
from services.project_workflow import run_stage
from sqlalchemy.orm import Session

router = APIRouter()


@router.post("/{project_id}")
def run_documentation_agent(
    project: Project = Depends(get_owned_project),
    db: Session = Depends(get_db),
):
    run_stage(db, project, "documentation")
    return {"message": "Documentation Agent completed successfully"}
