"""Publish frozen frontend bundles. Public responses are data for the sandbox only."""

import re
import secrets
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Response
from fastapi.responses import JSONResponse
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from api.studio import Database, OwnedProject, _snapshot
from models.publication import Publication
from schemas.publication import PublicationStatus, PublishRequest, is_frontend_path
from schemas.studio import Snapshot

_HEADERS = {"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"}
_MANAGE = "/studio/{project_id}/publication"
_INLINE = re.compile(r"(?i)(.+\.html?)\.inline-\d+\.js")


def _no_cache(response: Response):
    response.headers.update(_HEADERS)


router = APIRouter(tags=["Publishing"], dependencies=[Depends(_no_cache)])


def _check_source(body: PublishRequest, snapshot: Snapshot):
    if body.revision != snapshot.revision or body.source_id != snapshot.source_id:
        raise HTTPException(409, "Project files changed. Reload before publishing.")
    files = {file.path: file.content for file in snapshot.files}
    bundle = body.bundle
    if not bundle.scripts and not any(
        path.lower().endswith((".htm", ".html")) and is_frontend_path(path) for path in files
    ):
        raise HTTPException(422, "No frontend entry file to publish.")
    styles = []
    for module in bundle.modules:
        path = module.path
        inline = _INLINE.fullmatch(path)
        if path not in files and not (inline and inline[1] in files):
            raise HTTPException(422, "Preview module missing from the saved project.")
        if path.lower().endswith(".css"):
            styles.append(files[path])
    if bundle.styles != styles:
        raise HTTPException(422, "Preview styles do not match the saved project.")


@router.get(_MANAGE)
def publication(project: OwnedProject, db: Database) -> PublicationStatus:
    row = db.query(
        Publication.slug, Publication.revision, Publication.source_id, Publication.published_at
    ).filter_by(project_id=project.id).first()
    if not row:
        return PublicationStatus()
    return PublicationStatus(
        slug=row.slug,
        revision=row.revision,
        source_id=row.source_id,
        published_at=row.published_at.replace(tzinfo=UTC),
    )


@router.post(_MANAGE)
def publish(body: PublishRequest, project: OwnedProject, db: Database) -> PublicationStatus:
    # On republish update only the snapshot, retaining the original random URL.
    values = {
        "revision": body.revision,
        "source_id": body.source_id,
        "published_at": datetime.now(UTC).replace(tzinfo=None),
        "bundle": body.bundle.model_dump(mode="json", exclude_none=True),
    }
    insert = sqlite_insert if db.get_bind().dialect.name == "sqlite" else pg_insert
    statement = insert(Publication).values(
        project_id=project.id, slug=secrets.token_urlsafe(24), **values
    )
    db.execute(statement.on_conflict_do_update(
        index_elements=[Publication.project_id],
        set_={name: statement.excluded[name] for name in values},
    ))
    # Validate after obtaining the write lock so a delayed request from an older
    # tab cannot replace a newer publication. Nothing is visible before commit.
    try:
        _check_source(body, _snapshot(db, project))
    except HTTPException:
        db.rollback()
        raise
    result = publication(project, db)
    db.commit()
    return result


@router.delete(_MANAGE)
def unpublish(project: OwnedProject, db: Database) -> PublicationStatus:
    db.query(Publication).filter_by(project_id=project.id).delete()
    db.commit()
    return PublicationStatus()


@router.get("/sites/{slug}")
def site(slug: str, db: Database) -> JSONResponse:
    bundle = None
    if re.fullmatch(r"[A-Za-z0-9_-]{32}", slug):
        bundle = db.query(Publication.bundle).filter_by(slug=slug).scalar()
    if bundle is None:
        raise HTTPException(404, "Site unavailable", headers=_HEADERS)
    return JSONResponse(bundle, headers=_HEADERS)
