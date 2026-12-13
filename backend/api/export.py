import io
import json
import re
import zipfile

from fastapi import APIRouter, Depends, Response
from models.agent_output import AgentOutput
from routes.agent_outputs import get_project_outputs

router = APIRouter(prefix="/export", tags=["Export"])


def export_name(agent_name: str, output_id: int, used: set[str]) -> str:
    # Only emit portable file basenames, even for old records with unsafe names.
    name = re.sub(r"[^\w -]", "_", agent_name or "")[:80].strip() or "Agent"
    if re.fullmatch(r"CON|PRN|AUX|NUL|COM\d|LPT\d", name, flags=re.IGNORECASE):
        name = f"_{name}"
    filename = f"{name}.txt"
    while filename.casefold() in used:
        name = f"{name}-{output_id}"
        filename = f"{name}.txt"
    used.add(filename.casefold())
    return filename


@router.get("/{project_id}")
def export_project(
    project_id: int,
    outputs: list[AgentOutput] = Depends(get_project_outputs),
):
    archive = io.BytesIO()
    used: set[str] = set()
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as files:
        for output in outputs:
            filename = export_name(output.agent_name, output.id, used)
            files.writestr(filename, output.output or "")
        files.writestr(
            "README.md",
            f"# CodeForge AI Export\n\nProject ID: {project_id}\n\n"
            "Each text file contains an agent response. Repeated names include an output ID.\n",
        )
        metadata = {
            "project_id": project_id,
            "generated_by": "CodeForge AI",
            "agents": [output.agent_name for output in outputs],
            "total_outputs": len(outputs),
        }
        files.writestr("metadata.json", json.dumps(metadata, indent=2))

    return Response(
        archive.getvalue(),
        media_type="application/zip",
        headers={
            "Content-Disposition": f'attachment; filename="project_{project_id}.zip"',
            "Cache-Control": "private, no-store",
        },
    )
