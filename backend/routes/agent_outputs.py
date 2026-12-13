from database.database import get_db
from dependencies.auth_dependency import get_owned_project
from fastapi import APIRouter, Depends
from models.agent_output import AgentOutput
from models.project import Project
from sqlalchemy.orm import Session

router = APIRouter()


@router.get("/project/{project_id}")
def get_project_outputs(
    project: Project = Depends(get_owned_project),
    db: Session = Depends(get_db),
):
    return (
        db.query(AgentOutput)
        .filter(AgentOutput.project_id == project.id)
        .order_by(AgentOutput.id.desc())
        .all()
    )
