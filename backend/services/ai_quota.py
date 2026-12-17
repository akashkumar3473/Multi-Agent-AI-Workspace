"""Count outbound AI requests independently of workflow and chat transactions."""

import os
from datetime import datetime, timedelta, timezone
from math import ceil

from models.ai_usage import AIUsage
from sqlalchemy import case, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.orm import Session


class QuotaExceeded(Exception):
    def __init__(self, retry_after: int):
        super().__init__("Daily AI request limit reached")
        self.retry_after = retry_after


def _limit() -> int | None:
    value = os.getenv("AI_DAILY_REQUEST_LIMIT", "100").strip()
    if not (
        value.isascii() and value.isdecimal() and len(value) <= 19 and int(value) < 2**63
    ):
        raise RuntimeError("AI_DAILY_REQUEST_LIMIT must be a non-negative 64-bit integer")
    return int(value) or None  # Zero means track requests without imposing a limit.


def validate_config() -> None:
    _limit()


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _reset(now: datetime) -> datetime:
    return (now + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)


def _exhausted(now: datetime) -> QuotaExceeded:
    return QuotaExceeded(max(1, ceil((_reset(now) - now).total_seconds())))


def _used(db: Session, user_id: int, now: datetime) -> int:
    return db.scalar(
        select(AIUsage.used).where(AIUsage.user_id == user_id, AIUsage.day == now.date())
    ) or 0


def check_available(db: Session, user_id: int) -> None:
    """Leave project state untouched if no slot is available when a run starts."""
    limit = _limit()
    now = _now()
    if limit is not None and _used(db, user_id, now) >= limit:
        raise _exhausted(now)


def reserve(db: Session, user_id: int) -> None:
    """Reserve a slot before each provider call, including failed attempts."""
    limit = _limit()
    now = _now()
    day = now.date()
    insert = sqlite_insert if db.get_bind().dialect.name == "sqlite" else pg_insert
    # The first call of the day and concurrent parallel agents must share
    # one atomic check and increment. A delayed write cannot rewind the day.
    allowed = AIUsage.day == day
    if limit is not None:
        allowed &= AIUsage.used < limit
    statement = insert(AIUsage).values(user_id=user_id, day=day, used=1)
    statement = statement.on_conflict_do_update(
        index_elements=[AIUsage.user_id],
        set_={
            "day": day,
            "used": case((AIUsage.day < day, 1), else_=AIUsage.used + 1),
        },
        where=(AIUsage.day < day) | allowed,
    )
    if db.execute(statement).rowcount != 1:
        raise _exhausted(now)


def usage(db: Session, user_id: int) -> dict:
    now = _now()
    limit = _limit()
    used = _used(db, user_id, now)
    return {
        "used": used,
        "limit": limit,
        "remaining": max(0, limit - used) if limit is not None else None,
        "resets_at": _reset(now),
    }
