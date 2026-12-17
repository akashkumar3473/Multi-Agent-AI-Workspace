from datetime import datetime

from database.database import get_db
from dependencies.auth_dependency import get_current_user
from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel
from services.ai_quota import usage
from sqlalchemy.orm import Session

router = APIRouter()


class QuotaStatus(BaseModel):
    used: int
    limit: int | None
    remaining: int | None
    resets_at: datetime


@router.get("/quota", response_model=QuotaStatus, tags=["AI usage"])
def get_quota(
    response: Response,
    db: Session = Depends(get_db),
    current_user: dict = Depends(get_current_user),
):
    response.headers["Cache-Control"] = "no-store"
    return usage(db, current_user["user_id"])
