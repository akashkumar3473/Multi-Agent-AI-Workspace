"""HTTP authentication and project access checks shared by all routes."""

from database.database import get_db
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from models.project import Project
from models.user import User
from services.ai_context import ai_scope
from sqlalchemy.orm import Session
from utils.jwt_handler import decode_access_token

security = HTTPBearer(auto_error=False, bearerFormat="JWT")


def authenticated_claims(
    credentials: HTTPAuthorizationCredentials | None = Depends(security),
    db: Session = Depends(get_db),
) -> dict:
    claims = decode_access_token(credentials.credentials) if credentials else None
    if (
        claims
        and db.query(User.id)
        .filter(User.id == claims["user_id"], User.email == claims["email"])
        .first()
    ):
        return claims
    raise HTTPException(
        status_code=401,
        detail="Please sign in again",
        headers={"WWW-Authenticate": "Bearer"},
    )


async def get_current_user(claims: dict = Depends(authenticated_claims)):
    # FastAPI copies the request context into synchronous route workers.
    # The async dependency keeps the scope on the request task until cleanup.
    with ai_scope(claims["user_id"]):
        yield claims


def require_owned_project(db: Session, project_id: int, current_user: dict) -> Project:
    project = (
        db.query(Project)
        .filter(Project.id == project_id, Project.user_id == current_user["user_id"])
        .first()
    )
    if project is None:
        raise HTTPException(status_code=404, detail="Project not found")
    return project


def get_owned_project(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: dict = Depends(get_current_user),
) -> Project:
    return require_owned_project(db, project_id, current_user)
