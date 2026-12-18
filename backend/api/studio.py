from io import BytesIO
from typing import Annotated
from zipfile import ZIP_DEFLATED, ZipFile

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.orm import Session

from database.database import get_db
from dependencies.auth_dependency import get_owned_project
from models.agent_output import AgentOutput
from models.project import Project
from models.studio import StudioSnapshot
from schemas.studio import EditRequest, SaveSnapshot, Snapshot
from services.project_workflow import STAGES
from services.studio import generated_files, suggest_edit

OwnedProject = Annotated[Project, Depends(get_owned_project)]
Database = Annotated[Session, Depends(get_db)]


def private_response(response: Response):
    response.headers["Cache-Control"] = "private, no-store"


router = APIRouter(
    prefix="/studio/{project_id}", tags=["Project studio"], dependencies=[Depends(private_response)]
)


def _coding_outputs(db: Session, project_id: int):
    return db.query(AgentOutput).filter_by(
        project_id=project_id, agent_name=STAGES["coding"].agent
    )


def _snapshot(db: Session, project: Project, generated: bool = False) -> Snapshot:
    saved = db.get(StudioSnapshot, project.id)
    query = _coding_outputs(db, project.id).order_by(AgentOutput.id.desc())
    if saved and not generated:
        latest_id = query.with_entities(AgentOutput.id).limit(1).scalar()
        source_id, files = saved.source_id, saved.files
    else:
        latest = query.first()
        latest_id = source_id = latest.id if latest else None
        files = generated_files(latest.output if latest else None)
    return Snapshot(
        title=project.title,
        files=files,
        revision=saved.revision if saved else 0,
        source_id=source_id,
        latest_id=latest_id,
    )


@router.get("")
def current(project: OwnedProject, db: Database) -> Snapshot:
    return _snapshot(db, project)


@router.get("/generated")
def generated(project: OwnedProject, db: Database) -> Snapshot:
    return _snapshot(db, project, generated=True)


@router.post("/save")
def save(body: SaveSnapshot, project: OwnedProject, db: Database) -> Snapshot:
    if body.source_id is not None and not _coding_outputs(db, project.id).filter_by(
        id=body.source_id
    ).first():
        raise HTTPException(422, "Unknown coding output for this project")

    # A conditional UPDATE and a unique first INSERT protect against concurrent tabs
    # and multiple server processes without a read-then-write race.
    values = body.model_dump()
    values["revision"] += 1
    if body.revision:
        changed = (
            db.query(StudioSnapshot)
            .filter_by(project_id=project.id, revision=body.revision)
            .update(values, synchronize_session=False)
        )
    else:
        insert = sqlite_insert if db.get_bind().dialect.name == "sqlite" else pg_insert
        statement = insert(StudioSnapshot).values(project_id=project.id, **values)
        changed = db.execute(statement.on_conflict_do_nothing()).rowcount
    if changed != 1:
        db.rollback()
        raise HTTPException(409, "Project files changed. Reload before saving again.")
    snapshot = _snapshot(db, project)
    db.commit()
    return snapshot


@router.post("/suggest")
def suggest(body: EditRequest, project: OwnedProject, db: Database) -> dict[str, str]:
    # Release the authentication connection during the potentially slow provider call.
    db.close()
    return {"content": suggest_edit(body)}


@router.get("/download")
def download(project: OwnedProject, db: Database):
    snapshot = _snapshot(db, project)
    if not snapshot.files:
        raise HTTPException(404, "No source files to download")
    buffer = BytesIO()
    with ZipFile(buffer, "w", compression=ZIP_DEFLATED) as archive:
        for file in snapshot.files:
            archive.writestr(file.path, file.content)
    return Response(
        content=buffer.getvalue(),
        media_type="application/zip",
        headers={
            "Content-Disposition": f'attachment; filename="project-{project.id}-source.zip"',
            "Cache-Control": "private, no-store",
        },
    )
