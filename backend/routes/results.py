from dependencies.auth_dependency import get_owned_project
from fastapi import APIRouter, Depends
from models.agent_output import AgentOutput
from models.project import Project
from routes.agent_outputs import get_project_outputs

router = APIRouter()


@router.get("/{project_id}")
def get_project_results(
    project: Project = Depends(get_owned_project),
    outputs: list[AgentOutput] = Depends(get_project_outputs),
):
    return {
        "project_id": project.id,
        "project_title": project.title,
        "results": [{"agent": output.agent_name, "output": output.output} for output in outputs],
    }
