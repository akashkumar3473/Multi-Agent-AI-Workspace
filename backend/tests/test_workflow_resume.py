"""Exercise workflow checkpoints through separate authenticated HTTP requests."""

import json
from concurrent.futures import ThreadPoolExecutor
from threading import Event

import pytest
from models.workflow_checkpoint import WorkflowCheckpoint
from services.ai_provider import ProviderError
from sqlalchemy import select


def opening_step(system):
    if system.startswith("You are a senior software analyst"):
        return "Research"
    if system.startswith("You are a software architect"):
        return "Architecture"
    return None


@pytest.mark.parametrize(
    ("failed", "saved"),
    [
        ("Research", ["Architecture"]),
        ("Architecture", ["Research"]),
        ("Research + Architecture", []),
    ],
)
def test_parallel_failure_retries_only_missing_steps(
    client, auth, project_id, mock_ai, failed, saved
):
    def first_attempt(prompt, *, system):
        step = opening_step(system)
        assert step is not None
        if step not in saved:
            raise ProviderError()
        return "saved " + step

    url = f"/workflow/run/{project_id}"
    mock_ai.side_effect = first_attempt
    assert client.post(url, headers=auth).status_code == 503
    assert mock_ai.call_count == 2
    (project,) = client.get("/projects/all", headers=auth).json()
    assert (project["status"], project["workflow_step"]) == ("Failed", failed)
    assert project["checkpoint_steps"] == saved
    assert "saved " not in json.dumps(project)
    stream = client.get(f"/stream/{project_id}", headers=auth)
    events = [json.loads(line[6:]) for line in stream.text.splitlines() if line.startswith("data: ")]
    assert events[-1] == {"workflow": "failed"}
    assert {item["agent"]: item["status"] for item in events[:-1]} == {
        name: "completed" if name in saved else "failed" for name in ("Research", "Architecture")
    }
    assert client.get(f"/outputs/project/{project_id}", headers=auth).json() == []

    mock_ai.reset_mock()
    mock_ai.side_effect = None
    mock_ai.return_value = "retry"
    response = client.post(url, headers=auth)
    assert response.status_code == 200
    assert mock_ai.call_count == 5 - len(saved)
    for step in ("Research", "Architecture"):
        expected = "saved " + step if step in saved else "retry"
        assert response.json()[step.lower()] == expected
    (project,) = client.get("/projects/all", headers=auth).json()
    assert project["checkpoint_steps"] == []
    assert project["status"] == "Completed"


def test_resume_across_multiple_failures_keeps_attempts_separate(client, auth, project_id, mock_ai):
    url = f"/workflow/run/{project_id}"
    outputs = f"/outputs/project/{project_id}"
    mock_ai.return_value = "prior run"
    assert client.post(url, headers=auth).status_code == 200
    previous = client.get(outputs, headers=auth).json()
    assert len(previous) == 5

    # The next run must regenerate both opening agents even though old results exist.
    def fail_coding(prompt, *, system):
        if step := opening_step(system):
            return "fresh " + step
        raise ProviderError()

    mock_ai.reset_mock()
    mock_ai.side_effect = fail_coding
    assert client.post(url, headers=auth).status_code == 503
    assert mock_ai.call_count == 3
    assert client.get(outputs, headers=auth).json() == previous

    # A later standalone result must not replace the checkpoint for this attempt.
    standalone = {"project_id": project_id, "agent_name": "Research Agent", "output": "unrelated"}
    assert client.post("/agent-output/save", headers=auth, json=standalone).status_code == 200
    published = client.get(outputs, headers=auth).json()
    saved = {"Research", "Architecture"}
    for generated, failed in [("Coding", "Testing"), ("Testing", "Documentation")]:
        mock_ai.reset_mock()
        mock_ai.side_effect = ["fresh " + generated, ProviderError()]
        assert client.post(url, headers=auth).status_code == 503
        assert mock_ai.call_count == 2
        prompt = json.loads(mock_ai.call_args_list[0].args[0])
        if generated == "Coding":
            assert (prompt["research"], prompt["architecture"]) == (
                "fresh Research",
                "fresh Architecture",
            )
        else:
            assert prompt["code"] == "fresh Coding"
        saved.add(generated)
        (project,) = client.get("/projects/all", headers=auth).json()
        assert project["workflow_step"] == failed
        assert set(project["checkpoint_steps"]) == saved
        assert client.get(outputs, headers=auth).json() == published

    mock_ai.reset_mock()
    mock_ai.side_effect = ["fresh Documentation"]
    result = client.post(url, headers=auth)
    assert result.status_code == 200
    mock_ai.assert_called_once()
    prompt = json.loads(mock_ai.call_args.args[0])
    assert prompt["architecture"] == "fresh Architecture"
    assert prompt["code"] == "fresh Coding"
    assert prompt["test_plan"] == "fresh Testing"
    expected = {step.lower(): "fresh " + step for step in saved | {"Documentation"}}
    assert result.json() == {"message": "Workflow completed", **expected}
    rows = client.get(outputs, headers=auth).json()
    assert rows[5:] == published
    assert {row["output"] for row in rows[:5]} == set(expected.values())


def test_resume_is_exclusive_and_owner_scoped(client, auth, other_auth, project_id, mock_ai):
    url = f"/workflow/run/{project_id}"
    mock_ai.side_effect = ["opening", "opening", "code", "tests", ProviderError()]
    assert client.post(url, headers=auth).status_code == 503
    mock_ai.reset_mock()
    assert client.post(url, headers=other_auth).status_code == 404
    assert client.get("/projects/all", headers=other_auth).json() == []
    mock_ai.assert_not_called()

    entered, release = Event(), Event()

    def delayed_documentation(prompt, *, system):
        assert json.loads(prompt)["test_plan"] == "tests"
        entered.set()
        assert release.wait(timeout=10)
        return "documentation"

    mock_ai.side_effect = delayed_documentation
    with ThreadPoolExecutor(max_workers=1) as pool:
        resume = pool.submit(client.post, url, headers=auth)
        try:
            assert entered.wait(timeout=10)
            assert client.post(url, headers=auth).status_code == 409
            assert client.delete(f"/projects/delete/{project_id}", headers=auth).status_code == 409
        finally:
            release.set()
        assert resume.result(timeout=10).status_code == 200
    mock_ai.assert_called_once()


def test_deleting_failed_project_removes_checkpoints(client, auth, project_id, mock_ai, db):
    mock_ai.side_effect = ["opening", "opening", ProviderError()]
    assert client.post(f"/workflow/run/{project_id}", headers=auth).status_code == 503
    saved = select(WorkflowCheckpoint.output).where(WorkflowCheckpoint.project_id == project_id)
    assert db.scalars(saved).all() == ["opening", "opening"]
    db.close()
    assert client.delete(f"/projects/delete/{project_id}", headers=auth).status_code == 200
    assert db.scalars(saved).all() == []
