from database.database import get_db
from dependencies.auth_dependency import get_current_user, require_owned_project
from fastapi import APIRouter, Depends
from models.agent_output import AgentOutput
from routes.agent_outputs import get_project_outputs
from schemas.agent_output_schema import AgentOutputCreate
from sqlalchemy.orm import Session

router = APIRouter()


@router.post("/save")
def save_agent_output(
    data: AgentOutputCreate,
    db: Session = Depends(get_db),
    current_user: dict = Depends(get_current_user),
):
    require_owned_project(db, data.project_id, current_user)
    output = AgentOutput(**data.model_dump())
    db.add(output)
    db.flush()
    output_id = output.id
    db.commit()
    return {"message": "Output saved", "id": output_id}


# Both historical URLs serve the same list and enforce the same access check.
router.get("/project/{project_id}")(get_project_outputs)
