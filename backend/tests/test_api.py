"""End-to-end HTTP checks on isolated test data, with AI calls replaced by mocks."""

import io
import json
import time
from zipfile import ZipFile

import jwt
from database.seed_agents import seed_agents
from models.agent_output import AgentOutput
from models.project import Project
from utils import jwt_handler
from utils.auth import hash_password, verify_password


def test_public_routes_and_cors(client):
    assert client.get("/").status_code == 200
    assert client.get("/health").json() == {"status": "healthy"}
    for origin, allowed in [("http://localhost:5173", True), ("https://untrusted.invalid", False)]:
        result = client.options(
            "/projects/all",
            headers={
                "Origin": origin,
                "Access-Control-Request-Method": "GET",
                "Access-Control-Request-Headers": "authorization",
            },
        )
        assert (result.headers.get("access-control-allow-origin") == origin) is allowed


def test_register_login_and_profile(client, caplog):
    credentials = {"email": "new@example.com", "password": "Only for tests"}
    payload = {"name": " Jane ", **credentials}
    assert client.post("/auth/register", json=payload).status_code == 200
    assert client.post("/auth/register", json=payload).status_code == 400
    wrong = client.post("/auth/login", json={**credentials, "password": "no"})
    assert wrong.status_code == 401
    login = client.post("/auth/login", json=credentials)
    assert login.status_code == 200
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
    profile = client.get("/auth/me", headers=headers).json()["user"]
    assert profile["email"] == credentials["email"]
    assert time.time() < profile["exp"] <= time.time() + 86400
    assert "password" not in profile
    assert credentials["password"] not in caplog.text


def test_password_validation_and_legacy_hashes(client):
    data = {"name": "Test", "email": "test@example.com"}
    for value in ("secret", " " * 12, "界" * 25):
        response = client.post("/auth/register", json={**data, "password": value})
        assert response.status_code == 422
        assert value not in response.text
    legacy = hash_password("L" * 72)
    assert verify_password("L" * 80, legacy)
    assert not verify_password("incorrect", legacy)


def test_token_validation(client, auth):
    valid = jwt_handler.decode_access_token(auth["Authorization"].split()[1])
    for claims in (
        {**valid, "exp": 1},
        {**valid, "user_id": True},
        {**valid, "email": "other@example.com"},
        {key: value for key, value in valid.items() if key != "exp"},
    ):
        token = jwt.encode(claims, jwt_handler.SECRET_KEY, algorithm=jwt_handler.ALGORITHM)
        assert (
            client.get("/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401
        )
    assert client.get("/auth/me", headers={"Authorization": "Bearer invalid"}).status_code == 401


def test_private_endpoints_and_project_isolation(client, auth, other_auth, project_id, mock_ai):
    pid = project_id
    chat_id = client.post("/chat/new", headers=auth).json()["id"]
    protected = [
        ("GET", "/auth/me", None),
        ("GET", "/projects/all", None),
        ("POST", "/projects/create", {"title": "Example", "description": "Sample"}),
        ("GET", "/chat/all", None),
        ("POST", "/chat/new", None),
        ("GET", "/chat/stream?message=Test", None),
        ("GET", "/agents/", None),
        ("GET", "/agents/1", None),
        ("POST", "/agents/run", {"agent_id": 1, "prompt": "Test"}),
    ]
    scoped = [
        ("DELETE", f"/projects/delete/{pid}", None),
        (
            "POST",
            "/agent-output/save",
            {"project_id": pid, "agent_name": "Test", "output": "Example"},
        ),
        ("GET", f"/agent-output/project/{pid}", None),
        ("GET", f"/outputs/project/{pid}", None),
        ("POST", f"/workflow/run/{pid}", None),
        ("POST", f"/assistant/{pid}", {"question": "Test"}),
        ("GET", f"/chat/messages/{chat_id}", None),
        ("DELETE", f"/chat/{chat_id}", None),
        ("POST", f"/chat/send/{chat_id}", {"message": "Test"}),
        ("POST", "/chat/new", {"project_id": pid}),
        *(("GET", f"/{name}/{pid}", None) for name in ("report", "export", "results", "stream")),
        *(
            ("POST", f"/{name}/{pid}", None)
            for name in ("research", "architect", "coding", "testing", "documentation")
        ),
    ]
    for method, path, body in protected + scoped:
        response = client.request(method, path, json=body)
        assert response.status_code == 401, path
    for method, path, body in scoped:
        response = client.request(method, path, json=body, headers=other_auth)
        assert response.status_code == 404, path
    for path in ("/projects/all", "/chat/all"):
        assert client.get(path, headers=other_auth).json() == []
    mock_ai.assert_not_called()


def test_projects_outputs_and_downloads(client, auth, project_id, db):
    pid = project_id
    projects = client.get("/projects/all", headers=auth).json()
    assert [p["id"] for p in projects] == [pid]
    assert (
        client.post(
            "/projects/create", headers=auth, json={"title": "  ", "description": "Example"}
        ).status_code
        == 422
    )
    empty = client.get(f"/export/{pid}", headers=auth)
    assert set(ZipFile(io.BytesIO(empty.content)).namelist()) == {"README.md", "metadata.json"}
    names = ["Research Agent", "Research Agent", "../unsafe", "CON", "<span>"]
    for name in names:
        data = {"project_id": pid, "agent_name": name, "output": "a < b & c\n<font>plain text"}
        assert client.post("/agent-output/save", headers=auth, json=data).status_code == 200
    first = client.get(f"/agent-output/project/{pid}", headers=auth).json()
    assert [entry["agent_name"] for entry in first] == list(reversed(names))
    assert client.get(f"/outputs/project/{pid}", headers=auth).json() == first
    results = client.get(f"/results/{pid}", headers=auth).json()
    assert len(results["results"]) == len(names)
    report = client.get(f"/report/{pid}", headers=auth)
    assert report.content.startswith(b"%PDF-")
    archive = client.get(f"/export/{pid}", headers=auth)
    with ZipFile(io.BytesIO(archive.content)) as files:
        assert len(set(files.namelist())) == len(names) + 2
        assert all("/" not in name and name != "CON.txt" for name in files.namelist())
        assert json.loads(files.read("metadata.json"))["total_outputs"] == len(names)
    assert client.delete(f"/projects/delete/{pid}", headers=auth).status_code == 200
    assert db.query(AgentOutput).count() == 0
    assert db.query(Project).count() == 0


def test_agent_registry_and_workflows(client, auth, project_id, mock_ai):
    seed_agents()
    seed_agents()
    agents = client.get("/agents/", headers=auth).json()
    assert len(agents) == 8
    aid = agents[0]["id"]
    assert client.get(f"/agents/{aid}", headers=auth).json() == agents[0]
    reply = client.post("/agents/run", headers=auth, json={"agent_id": aid, "prompt": "Review"})
    assert reply.json()["response"] == mock_ai.return_value
    for name in ("research", "architect", "coding", "testing", "documentation"):
        response = client.post(f"/{name}/{project_id}", headers=auth)
        assert response.status_code == 200, name
    complete = client.post(f"/workflow/run/{project_id}", headers=auth)
    assert complete.status_code == 200
    assert complete.json()["documentation"] == mock_ai.return_value
    assert len(client.get(f"/outputs/project/{project_id}", headers=auth).json()) == 10
    stream = client.get(f"/stream/{project_id}", headers=auth)
    events = [
        json.loads(line[6:]) for line in stream.text.splitlines() if line.startswith("data: ")
    ]
    assert events[-1] == {"workflow": "completed"}
    assert len([item for item in events if item.get("status") == "completed"]) == 5
    answer = client.post(f"/assistant/{project_id}", headers=auth, json={"question": "Explain"})
    assert answer.json() == {"answer": mock_ai.return_value}


def test_chat_roundtrip(client, auth, project_id, mock_ai):
    chat_id = client.post("/chat/new", headers=auth, json={"project_id": project_id}).json()["id"]
    data = {"message": "Explain the project", "project_id": project_id}
    reply = client.post(f"/chat/send/{chat_id}", headers=auth, json=data).json()
    assert reply["reply"] == mock_ai.return_value
    chat = client.get("/chat/all", headers=auth).json()[0]
    assert chat["title"] == reply["title"] != "New Chat"
    history = client.get(f"/chat/messages/{chat_id}", headers=auth).json()
    assert [m["role"] for m in history] == ["user", "assistant"]
    stream = client.get("/chat/stream", headers=auth, params={"message": "Review"})
    assert mock_ai.return_value in stream.text
    assert '"done": true' in stream.text
    assert client.delete(f"/chat/{chat_id}", headers=auth).status_code == 200
    assert client.get("/chat/all", headers=auth).json() == []
