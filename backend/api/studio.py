from datetime import datetime, timezone
from io import BytesIO
from typing import Annotated
from zipfile import ZIP_DEFLATED, ZipFile

from fastapi import APIRouter, Depends, HTTPException, Path, Response
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.orm import Session, load_only

from database.database import get_db
from dependencies.auth_dependency import get_owned_project
from models.agent_output import AgentOutput
from models.project import Project
from models.studio import StudioSnapshot, StudioVersion
from schemas.intelligence import IntelligenceReply, IntelligenceRequest
from schemas.studio import EditRequest, FixRequest, SaveSnapshot, Snapshot, VersionInfo
from services.intelligence import assist
from services.project_workflow import STAGES
from services.studio import generated_files, suggest_edit

OwnedProject = Annotated[Project, Depends(get_owned_project)]
Database = Annotated[Session, Depends(get_db)]
HISTORY_LIMIT = 20


def private_response(response: Response):
    response.headers["Cache-Control"] = "private, no-store"


router = APIRouter(
    prefix="/studio/{project_id}", tags=["Project studio"], dependencies=[Depends(private_response)]
)


def _coding_outputs(db: Session, project_id: int):
    return db.query(AgentOutput).filter_by(
        project_id=project_id, agent_name=STAGES["coding"].agent
    ).order_by(AgentOutput.id.desc())


def _snapshot(db: Session, project: Project, generated: bool = False) -> Snapshot:
    saved = db.get(StudioSnapshot, project.id)
    query = _coding_outputs(db, project.id)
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


@router.get("/versions")
def versions(project: OwnedProject, db: Database) -> list[VersionInfo]:
    rows = (
        db.query(
            StudioVersion.revision,
            StudioVersion.created_at,
            StudioVersion.file_count,
            StudioVersion.source_id,
        )
        .filter_by(project_id=project.id)
        .order_by(StudioVersion.revision.desc())
        .limit(HISTORY_LIMIT)
        .all()
    )
    if rows:
        return [VersionInfo.model_validate(row, from_attributes=True) for row in rows]

    # Before the first save with history enabled, the only copy is the generated
    # code or a legacy working copy. Neither has a known save time.
    current = _snapshot(db, project)
    if not current.revision and not current.files:
        return []
    return [
        VersionInfo(
            revision=current.revision,
            created_at=None,
            file_count=len(current.files),
            source_id=current.source_id,
        )
    ]


@router.get("/versions/{revision}")
def version(
    revision: Annotated[int, Path(ge=0, lt=2**31 - 1)], project: OwnedProject, db: Database
) -> Snapshot:
    saved = db.get(StudioVersion, (project.id, revision))
    if saved is None:
        current = _snapshot(db, project)
        if revision == current.revision and (revision or current.files):
            return current
        raise HTTPException(404, "Version not found")
    latest_id = _coding_outputs(db, project.id).with_entities(AgentOutput.id).limit(1).scalar()
    return Snapshot(
        title=project.title,
        revision=revision,
        source_id=saved.source_id,
        latest_id=latest_id,
        files=saved.files,
    )


def _previous_version(db: Session, project_id: int, body: SaveSnapshot) -> StudioVersion | None:
    source = None
    if body.source_id is not None:
        outputs = _coding_outputs(db, project_id).filter_by(id=body.source_id)
        if body.revision:
            outputs = outputs.options(load_only(AgentOutput.id))
        source = outputs.first()
        if source is None:
            raise HTTPException(422, "Unknown coding output for this project")
    if not body.revision:
        if source is None:
            source = _coding_outputs(db, project_id).first()
        if source:
            files = [file.model_dump() for file in generated_files(source.output)]
            if files:
                return StudioVersion.capture(project_id, 0, source.id, files)
        return None

    # Only read the previous tree for projects saved before version history.
    # Match the same revision as the conditional update below.
    revision = body.revision
    recorded = db.query(StudioVersion).filter_by(project_id=project_id, revision=revision).exists()
    legacy = (
        db.query(StudioSnapshot.source_id, StudioSnapshot.files)
        .filter_by(project_id=project_id, revision=revision)
        .filter(~recorded)
        .first()
    )
    if legacy:
        return StudioVersion.capture(project_id, revision, legacy.source_id, legacy.files)
    return None


@router.post("/save")
def save(body: SaveSnapshot, project: OwnedProject, db: Database) -> Snapshot:
    previous = _previous_version(db, project.id, body)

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

    # Only the winning writer can append and prune history. The working copy
    # and its history become visible together when this transaction commits.
    if previous is not None:
        db.add(previous)
    db.add(StudioVersion.capture(project.id, **values, created_at=datetime.now(timezone.utc)))
    cutoff = values["revision"] - HISTORY_LIMIT
    if cutoff >= 0:
        db.query(StudioVersion).filter(
            StudioVersion.project_id == project.id, StudioVersion.revision <= cutoff
        ).delete(synchronize_session=False)
    snapshot = _snapshot(db, project)
    db.commit()
    return snapshot


@router.post("/suggest")
def suggest(body: EditRequest, project: OwnedProject, db: Database) -> dict[str, str]:
    # Release the authentication connection during the potentially slow provider call.
    db.close()
    return {"content": suggest_edit(body)}


@router.post("/fix")
def fix(body: FixRequest, project: OwnedProject, db: Database) -> dict[str, str]:
    """Return a proposed fix for the open buffer. Studio saves only after review."""
    db.close()
    return {"content": suggest_edit(body)}


@router.post("/intelligence", response_model_exclude_none=True)
def intelligence(body: IntelligenceRequest, project: OwnedProject, db: Database) -> IntelligenceReply:
    """Use the selected editor buffers only. All proposals stay in the browser until saved."""
    saved_paths = set()
    if body.action in {"edit", "fix"}:
        saved_paths = {file.path for file in _snapshot(db, project).files}
    db.close()
    return assist(body, saved_paths)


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
