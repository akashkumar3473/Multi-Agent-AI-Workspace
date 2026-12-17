from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from threading import Barrier

import pytest
from database.database import SessionLocal
from models.ai_usage import AIUsage
from services import ai_quota


def reserve(user_id):
    with SessionLocal.begin() as db:
        ai_quota.reserve(db, user_id)


@pytest.fixture
def owner(client, auth):
    return client.get("/auth/me", headers=auth).json()["user"]["user_id"]


@pytest.fixture(autouse=True)
def quota_clock(monkeypatch):
    now = datetime(2026, 12, 31, 23, 59, 59, 950_000, tzinfo=timezone.utc)
    monkeypatch.setattr(ai_quota, "_now", lambda: now)
    monkeypatch.setenv("AI_DAILY_REQUEST_LIMIT", "3")
    return now


def test_quota_private_and_read_only(client, auth, other_auth, owner, db):
    assert client.get("/quota").status_code == 401
    response = client.get("/quota", headers=auth)
    assert response.status_code == 200
    assert response.headers["Cache-Control"] == "no-store"
    assert response.json() == {
        "used": 0,
        "limit": 3,
        "remaining": 3,
        "resets_at": "2027-01-01T00:00:00Z",
    }
    assert db.query(AIUsage).count() == 0
    db.close()
    reserve(owner)
    assert client.get("/quota", headers=auth).json()["remaining"] == 2
    assert client.get(f"/quota?user_id={owner}", headers=other_auth).json()["used"] == 0


def test_only_available_slots_are_claimed_concurrently(owner, client, auth):
    start = Barrier(8, timeout=10)

    def attempt():
        start.wait()
        try:
            reserve(owner)
            return True
        except ai_quota.QuotaExceeded:
            return False

    with ThreadPoolExecutor(max_workers=8) as pool:
        attempts = [pool.submit(attempt) for _ in range(8)]
        assert sum(a.result() for a in attempts) == 3
    result = client.get("/quota", headers=auth).json()
    assert result["used"] == 3 and result["remaining"] == 0


def test_preflight_does_not_reserve_or_charge(owner, db, monkeypatch):
    monkeypatch.setenv("AI_DAILY_REQUEST_LIMIT", "1")
    ai_quota.check_available(db, owner)
    ai_quota.check_available(db, owner)
    assert ai_quota.usage(db, owner)["used"] == 0
    db.close()
    reserve(owner)
    with pytest.raises(ai_quota.QuotaExceeded) as denied:
        ai_quota.check_available(db, owner)
    assert denied.value.retry_after == 1
    assert ai_quota.usage(db, owner)["used"] == 1
    monkeypatch.setenv("AI_DAILY_REQUEST_LIMIT", "0")
    ai_quota.check_available(db, owner)


def test_daily_rollover_reuses_one_counter(owner, client, auth, db, monkeypatch, quota_clock):
    monkeypatch.setenv("AI_DAILY_REQUEST_LIMIT", "1")
    reserve(owner)
    with pytest.raises(ai_quota.QuotaExceeded) as denied:
        reserve(owner)
    assert denied.value.retry_after == 1
    midnight = quota_clock + timedelta(milliseconds=50)
    monkeypatch.setattr(ai_quota, "_now", lambda: midnight)
    assert client.get("/quota", headers=auth).json() == {
        "used": 0,
        "limit": 1,
        "remaining": 1,
        "resets_at": "2027-01-02T00:00:00Z",
    }
    reserve(owner)
    with pytest.raises(ai_quota.QuotaExceeded) as denied:
        reserve(owner)
    assert denied.value.retry_after == 86400
    row = db.query(AIUsage).one()
    assert row.day == midnight.date() and row.used == 1


def test_uncapped_tracking_and_lowered_limit(owner, client, auth, monkeypatch):
    monkeypatch.setenv("AI_DAILY_REQUEST_LIMIT", "0")
    for _ in range(4):
        reserve(owner)
    reading = client.get("/quota", headers=auth).json()
    assert reading["used"] == 4
    assert reading["limit"] is None and reading["remaining"] is None
    monkeypatch.setenv("AI_DAILY_REQUEST_LIMIT", "2")
    with pytest.raises(ai_quota.QuotaExceeded):
        reserve(owner)
    assert client.get("/quota", headers=auth).json()["remaining"] == 0


@pytest.mark.parametrize("invalid", ["", "-1", "2.5", "true", str(2**63)])
def test_invalid_limit_rejected(monkeypatch, invalid):
    monkeypatch.setenv("AI_DAILY_REQUEST_LIMIT", invalid)
    with pytest.raises(RuntimeError, match="AI_DAILY_REQUEST_LIMIT"):
        ai_quota.validate_config()
