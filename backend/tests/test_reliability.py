"""Private progress, request accounting and recovery across real HTTP routes."""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from functools import partial
from threading import Event

import pytest
from fastapi import HTTPException
from models.project import Project
from models.workflow_state import WorkflowState
from services import ai_provider, ai_quota
from services.ai_context import ai_scope, before_attempt
from services.workflow_progress import STALE_AFTER, Run, track_legacy_runs


@pytest.fixture
def attempts(monkeypatch):
    calls = []

    def reply(client, key, system, prompt):
        calls.append(system)
        return "private result"

    monkeypatch.setenv("OPENROUTER_API_KEY", "test-credential")
    monkeypatch.setattr(ai_provider, "get_client", lambda: None)
    monkeypatch.setattr(ai_provider, "PROVIDERS", (("OPENROUTER", reply),))
    return calls


def test_quota_during_run_then_resume(client, auth, other_auth, project_id, attempts, monkeypatch):
    url = f"/workflow/run/{project_id}"
    monkeypatch.setenv("AI_DAILY_REQUEST_LIMIT", "3")
    blocked = client.post(url, headers=auth)
    assert blocked.status_code == 429 and blocked.json()["code"] == "ai_quota_exceeded"
    assert int(blocked.headers["Retry-After"]) == blocked.json()["retry_after"] > 0
    listing = client.get("/projects/all", headers=auth)
    assert "private result" not in listing.text and "test-credential" not in listing.text
    (project,) = listing.json()
    assert project["workflow_step"] == "Testing" and project["status"] == "Failed"
    assert project["error_code"] == "ai_quota_exceeded" and project["retry_at"]
    assert project["checkpoint_steps"] == ["Research", "Architecture", "Coding"]
    assert [a["step"] for a in project["attempts"]] == project["checkpoint_steps"]
    assert client.get("/projects/all", headers=other_auth).json() == []
    assert client.get("/quota", headers=other_auth).json()["used"] == 0
    assert client.get("/quota", headers=auth).json()["used"] == len(attempts) == 3
    assert client.post(url, headers=auth).status_code == 429
    assert client.get("/projects/all", headers=auth).json() == [project]

    tomorrow = datetime.now(timezone.utc) + timedelta(days=1)
    monkeypatch.setattr(ai_quota, "_now", lambda: tomorrow)
    assert client.post(url, headers=auth).status_code == 200
    assert client.get("/quota", headers=auth).json()["used"] == 2
    (completed,) = client.get("/projects/all", headers=auth).json()
    assert completed["status"] == "Completed" and len(attempts) == 5
    assert completed["error_code"] is None and completed["retry_at"] is None
    assert len(completed["attempts"]) == 5
    assert all(a["provider"] == "OPENROUTER" for a in completed["attempts"])


def test_quota_covers_chat_assistant_and_single_stage(
    client, auth, project_id, attempts, monkeypatch
):
    monkeypatch.setenv("AI_DAILY_REQUEST_LIMIT", "3")
    chat = client.post("/chat/new", headers=auth).json()["id"]
    assert client.post(f"/research/{project_id}", headers=auth).status_code == 200
    assert client.post(
        f"/assistant/{project_id}", headers=auth, json={"question": "Explain"}
    ).status_code == 200
    assert client.get("/chat/stream?message=Hello", headers=auth).status_code == 200
    denied = client.post(f"/chat/send/{chat}", headers=auth, json={"message": "Hello"})
    assert denied.status_code == 429 and len(attempts) == 3
    assert client.get(f"/chat/messages/{chat}", headers=auth).json() == []
    assert client.get("/quota", headers=auth).json()["remaining"] == 0


def test_abandoned_workflow_recovers_and_late_worker_cannot_publish(
    client, db, auth, other_auth, project_id, attempts, monkeypatch
):
    url = f"/workflow/run/{project_id}"
    started, release = Event(), Event()
    normal = ai_provider.PROVIDERS[0][1]

    def pause_once(*args):
        if "full-stack" in args[2] and not started.is_set():
            started.set()
            assert release.wait(timeout=20)
            return "late result"
        return normal(*args)

    monkeypatch.setattr(ai_provider, "PROVIDERS", (("OPENROUTER", pause_once),))
    with ThreadPoolExecutor(max_workers=1) as pool:
        original = pool.submit(client.post, url, headers=auth)
        try:
            assert started.wait(timeout=10)
            (p,) = client.get("/projects/all", headers=auth).json()
            assert p["status"] == "Running" and p["workflow_step"] == "Coding"
            assert len(p["attempts"]) == 3
            state = db.get(WorkflowState, project_id)
            old = Run(project_id, state.run_token)
            state.updated_at -= STALE_AFTER + 1
            db.commit()
            assert client.get("/projects/all", headers=other_auth).json() == []
            db.refresh(state)
            assert state.run_token == old.token
            db.close()
            (p,) = client.get("/projects/all", headers=auth).json()
            assert p["status"] == "Failed" and p["error_code"] == "workflow_interrupted"
            assert p["checkpoint_steps"] == ["Research", "Architecture"]
            with ai_scope(p["user_id"], partial(old.report, "coding")):
                with pytest.raises(HTTPException) as stale:
                    before_attempt("OPENROUTER", 1)
                assert stale.value.status_code == 409
            assert client.get("/quota", headers=auth).json()["used"] == 3
            assert client.post(url, headers=auth).status_code == 200
        finally:
            release.set()
        assert original.result(timeout=10).status_code == 409
    assert client.get("/quota", headers=auth).json()["used"] == 6
    assert client.get("/projects/all", headers=auth).json()[0]["status"] == "Completed"
    rows = client.get(f"/outputs/project/{project_id}", headers=auth).json()
    assert len(rows) == 5 and all(row["output"] == "private result" for row in rows)
    assert client.delete(f"/projects/delete/{project_id}", headers=auth).status_code == 200
    assert db.get(WorkflowState, project_id) is None


def test_unexpected_failure_is_safe_after_refresh(client, auth, project_id, mock_ai, caplog):
    mock_ai.side_effect = ["one", "two", RuntimeError("secret debug text")]
    response = client.post(f"/workflow/run/{project_id}", headers=auth)
    assert response.status_code == 500
    listing = client.get("/projects/all", headers=auth)
    assert listing.json()[0]["error_code"] == "workflow_failed"
    assert "secret debug text" not in response.text + listing.text + caplog.text


def test_legacy_running_project_gets_one_grace_period(db, client, auth, project_id, mock_ai):
    project = db.get(Project, project_id)
    project.status, project.workflow_step = "Running", "Research + Architecture"
    db.commit()
    track_legacy_runs(db)
    db.commit()
    url = f"/workflow/run/{project_id}"
    assert client.post(url, headers=auth).status_code == 409
    state = db.get(WorkflowState, project_id)
    state.updated_at -= STALE_AFTER + 2
    db.commit()
    track_legacy_runs(db)
    db.commit()
    assert client.post(url, headers=auth).status_code == 200
    assert mock_ai.call_count == 5
