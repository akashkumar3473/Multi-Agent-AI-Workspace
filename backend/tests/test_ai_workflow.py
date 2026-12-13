import json

import pytest
from api.chat import sending
from models.agent_output import AgentOutput
from models.project import Project
from services.ai_provider import ProviderError
from sqlalchemy import select


def test_failed_workflow_preserves_last_run(client, db, auth, project_id, mock_ai):
    db.add(AgentOutput(project_id=project_id, agent_name="Coding Agent", output="prior work"))
    db.commit()
    mock_ai.side_effect = ["research", "architecture", ProviderError("private upstream error")]
    response = client.post(f"/workflow/run/{project_id}", headers=auth)
    assert response.status_code == 503
    assert "private" not in response.text
    assert mock_ai.call_count == 3
    project = db.get(Project, project_id)
    assert (project.status, project.workflow_step) == ("Failed", "Coding")
    assert db.scalars(select(AgentOutput.output)).all() == ["prior work"]


def test_running_workflow_cannot_be_started_twice(client, db, auth, project_id, mock_ai):
    db.get(Project, project_id).status = "Running"
    db.commit()
    assert client.post(f"/workflow/run/{project_id}", headers=auth).status_code == 409
    assert client.post(f"/research/{project_id}", headers=auth).status_code == 409
    mock_ai.assert_not_called()


def test_standalone_agent_uses_latest_non_null_prerequisites(client, db, auth, project_id, mock_ai):
    for name, text in [
        ("Research Agent", "old"),
        ("Research Agent", "updated"),
        ("Research Agent", None),
        ("Architect Agent", "architecture"),
    ]:
        db.add(AgentOutput(project_id=project_id, agent_name=name, output=text))
    db.commit()
    assert client.post(f"/coding/{project_id}", headers=auth).status_code == 200
    prompt = json.loads(mock_ai.call_args.args[0])
    assert prompt["research"] == "updated"
    assert prompt["architecture"] == "architecture"


@pytest.mark.parametrize("endpoint", ["coding", "testing", "documentation"])
def test_missing_prerequisites_do_not_trigger_generation(
    client, auth, project_id, mock_ai, endpoint
):
    assert client.post(f"/{endpoint}/{project_id}", headers=auth).status_code == 400
    mock_ai.assert_not_called()


def test_failed_chat_is_safe_to_retry(client, auth, mock_ai):
    chat_id = client.post("/chat/new", headers=auth).json()["id"]
    url = f"/chat/send/{chat_id}"
    payload = {"message": "Write a guide to query indexing"}
    mock_ai.side_effect = ProviderError()
    assert client.post(url, headers=auth, json=payload).status_code == 503
    assert client.get(f"/chat/messages/{chat_id}", headers=auth).json() == []
    mock_ai.side_effect = None
    sent = client.post(url, headers=auth, json=payload).json()
    assert sent["title"] and sent["title"] != "New Chat"
    assert len(client.get(f"/chat/messages/{chat_id}", headers=auth).json()) == 2


def test_chat_rejects_foreign_context_and_parallel_sends(
    client, auth, other_auth, project_id, mock_ai
):
    chat_id = client.post("/chat/new", headers=other_auth).json()["id"]
    url = f"/chat/send/{chat_id}"
    assert (
        client.post("/chat/new", headers=other_auth, json={"project_id": project_id}).status_code
        == 404
    )
    assert (
        client.post(
            url, headers=other_auth, json={"message": "hello", "project_id": project_id}
        ).status_code
        == 404
    )
    with sending(chat_id):
        assert client.post(url, headers=other_auth, json={"message": "hello"}).status_code == 409
    mock_ai.assert_not_called()


def test_assistant_uses_owned_artifacts(client, db, auth, project_id, mock_ai):
    db.add(AgentOutput(project_id=project_id, agent_name="Testing Agent", output="plan"))
    db.commit()
    response = client.post(
        f"/assistant/{project_id}", headers=auth, json={"question": "What needs testing?"}
    )
    assert response.json()["answer"] == mock_ai.return_value
    assert json.loads(mock_ai.call_args.args[0])["outputs"]["testing"] == "plan"
