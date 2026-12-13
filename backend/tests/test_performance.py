import json
import threading

from database.add_indexes import add_indexes
from database.database import engine
from models.chat_message import ChatMessage
from services.gemini_service import split_first_reply
from sqlalchemy import inspect


def test_migration_can_run_twice():
    add_indexes(engine)
    add_indexes(engine)
    for table, field in (
        ("chat", "user_id"),
        ("projects", "user_id"),
        ("chat_messages", "chat_id"),
        ("agent_outputs", "project_id"),
    ):
        assert [field] in [ix["column_names"] for ix in inspect(engine).get_indexes(table)]


def test_parallel_initial_stages_then_dependencies(client, auth, project_id, mock_ai):
    ready = threading.Barrier(2, timeout=5)

    def generate(prompt, *, system):
        if system.startswith(("You are a senior software analyst", "You are a software architect")):
            ready.wait()
            return "research" if "analyst" in system else "architecture"
        data = json.loads(prompt)
        if "research" in data:
            assert data["research"] == "research" and data["architecture"] == "architecture"
            return "code"
        assert data["code"] == "code"
        if "test_plan" in data:
            assert data["test_plan"] == "tests"
            return "documentation"
        return "tests"

    mock_ai.side_effect = generate
    result = client.post(f"/workflow/run/{project_id}", headers=auth)
    assert result.status_code == 200 and result.json()["documentation"] == "documentation"
    assert mock_ai.call_count == 5


def test_title_and_reply_use_one_call(client, auth, mock_ai):
    chat = client.post("/chat/new", headers=auth).json()
    mock_ai.return_value = "TITLE: Project review\nYour report"
    sent = client.post(f"/chat/send/{chat['id']}", json={"message": "Review"}, headers=auth)
    assert sent.json() == {"title": "Project review", "reply": "Your report"}
    assert mock_ai.call_count == 1
    assert split_first_reply("One two", "Answer") == ("One two", "Answer")
    assert split_first_reply("One two", "TITLE: incomplete")[1] == "TITLE: incomplete"


def test_history_is_bounded_without_removing_messages(client, auth, db, mock_ai):
    chat = client.post("/chat/new", headers=auth).json()
    db.add_all(
        ChatMessage(role="user", content=str(i) + "-" * 2000, chat_id=chat["id"]) for i in range(40)
    )
    db.commit()
    sent = client.post(f"/chat/send/{chat['id']}", headers=auth, json={"message": "continue"})
    assert sent.status_code == 200
    history = json.loads(mock_ai.call_args.args[0])["history"]
    assert len(history) <= 24 and history[-1]["content"].startswith("39")
    assert sum(len(m["content"]) for m in history) <= 24000
    assert len(client.get(f"/chat/messages/{chat['id']}", headers=auth).json()) == 42
