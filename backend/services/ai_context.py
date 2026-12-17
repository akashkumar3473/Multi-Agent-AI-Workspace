"""Carry account and stage identity to the shared provider boundary."""

from collections.abc import Callable
from contextlib import contextmanager
from contextvars import ContextVar

from database.database import SessionLocal
from services.ai_quota import reserve
from sqlalchemy.orm import Session

Progress = Callable[[Session, str, int, float | None], None]
_account: ContextVar[int | None] = ContextVar("ai_account", default=None)
_progress: ContextVar[Progress | None] = ContextVar("ai_progress", default=None)


@contextmanager
def ai_scope(user_id: int, progress: Progress | None = None):
    account = _account.set(user_id)
    observer = _progress.set(progress)
    try:
        yield
    finally:
        _progress.reset(observer)
        _account.reset(account)


def before_attempt(provider: str, retries: int) -> None:
    # Direct library calls have no signed-in account. API calls and each
    # workflow worker always enter a scope before reaching this boundary.
    if (user_id := _account.get()) is not None:
        # Roll back the quota slot if the run was interrupted before dispatch.
        with SessionLocal.begin() as db:
            reserve(db, user_id)
            if report := _progress.get():
                report(db, provider, retries, None)


def on_retry(provider: str, retries: int, delay: float) -> None:
    if report := _progress.get():
        with SessionLocal.begin() as db:
            report(db, provider, retries, delay)
