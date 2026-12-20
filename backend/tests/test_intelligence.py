"""Exercise project-aware AI through the same ownership, quota and save boundaries as Studio."""

import json

import pytest

from services import ai_provider

APP = {"path": "src/App.jsx", "content": 'import "./app.css";\nexport default () => <h1>Draft</h1>'}
STYLE = {"path": "src/app.css", "content": "h1 { color: red; }"}
CONTEXT = {"files": [APP, STYLE], "active": APP["path"]}
CHAT = {**CONTEXT, "action": "chat", "instruction": "What styles the title?"}
EDIT = {**CONTEXT, "action": "edit", "instruction": "Update the title and its color."}
FIX = {**CONTEXT, "action": "fix", "diagnostic": "ReferenceError: title is not defined"}
CHECK = {"action": "text", "selector": "h1", "text": "Ready"}
FINDING = {"path": APP["path"], "line": 2, "severity": "low", "message": "Avoid fixed text."}
CHANGES = [
    {"path": APP["path"], "edits": [{"before": ">Draft<", "after": ">Ready<"}]},
    {**STYLE, "content": "h1 { color: green; }"},
    {"path": "src/help.md", "content": "Colors live in app.css."},
]
ANSWER = {"message": "Updated title and color.", "changes": CHANGES, "tests": [CHECK]}


@pytest.fixture
def url(project_id):
    return f"/studio/{project_id}/intelligence"


def test_project_ai_owner_only(client, url, other_auth, mock_ai):
    for headers, status in [({}, 401), (other_auth, 404)]:
        assert client.post(url, headers=headers, json=CHAT).status_code == status
    mock_ai.assert_not_called()


def test_chat_uses_unsaved_selection_and_explicit_history_only(client, url, auth, mock_ai):
    chat = {**CHAT, "history": [
        {"role": "user", "content": "Where is the heading?"},
        {"role": "assistant", "content": "src/App.jsx"},
    ]}
    mock_ai.return_value = "The red h1 rule is in src/app.css."
    response = client.post(url, headers=auth, json=chat)
    assert response.status_code == 200
    assert "no-store" in response.headers["cache-control"]
    assert response.json() == {
        "message": mock_ai.return_value, "changes": [], "tests": [], "findings": []
    }
    assert json.loads(mock_ai.call_args.args[0]) == chat
    assert "untrusted" in mock_ai.call_args.kwargs["system"]
    assert client.post(url, headers=auth, json=CHAT).status_code == 200
    assert json.loads(mock_ai.call_args.args[0]) == CHAT


def test_review_and_test_plan_have_typed_replies(client, url, auth, mock_ai):
    steps = [
        {"action": "exists", "selector": "#root"},
        {"action": "click", "selector": "#add"},
        CHECK,
    ]
    for action, payload in [
        ("review", {"findings": [FINDING]}), ("review", {"findings": []}), ("tests", {"tests": steps})
    ]:
        mock_ai.return_value = json.dumps({"message": "Checked selections", **payload})
        response = client.post(url, headers=auth, json={**CONTEXT, "action": action})
        assert response.status_code == 200
        assert response.json() == {
            "message": "Checked selections", "changes": [], "tests": [], "findings": [], **payload
        }


@pytest.mark.parametrize("body", [EDIT, FIX])
def test_proposals_support_new_files_and_exact_edits_without_saving(client, url, auth, mock_ai, body):
    studio = url.removesuffix("/intelligence")
    saved = {"revision": 0, "source_id": None, "files": [
        {**APP, "content": "old version"},
        {"path": "src/unselected.js", "content": "private draft"},
    ]}
    before = client.post(studio + "/save", headers=auth, json=saved).json()
    fence = "\x60" * 3
    mock_ai.return_value = f"{fence}json\n{json.dumps(ANSWER)}\n{fence}"
    response = client.post(url, headers=auth, json=body)
    assert response.status_code == 200
    assert response.json() == {
        **ANSWER, "findings": [], "changes": [
            {**APP, "content": APP["content"].replace("Draft", "Ready")}, *CHANGES[1:]
        ],
    }
    assert mock_ai.call_count == 1
    assert json.loads(mock_ai.call_args.args[0]) == body
    assert "private draft" not in mock_ai.call_args.kwargs["system"]
    assert client.get(studio, headers=auth).json() == before
    assert len(client.get(studio + "/versions", headers=auth).json()) == 1

    for path in ["src/unselected.js", "SRC/UNSELECTED.js", "src/unselected.js/script.js"]:
        mock_ai.return_value = json.dumps({
            **ANSWER, "changes": [*CHANGES, {"path": path, "content": "not selected"}]
        })
        assert client.post(url, headers=auth, json=body).json()["code"] == "ai_incomplete"


def test_context_and_history_must_be_safe_and_bounded_before_dispatch(client, url, auth, mock_ai):
    sensitive = 'const apiKey = "private-sample";'
    turn = {"role": "user", "content": "prior request"}
    for update in [
        {"files": []}, {"files": [APP, {**APP, "path": "SRC/APP.jsx"}]},
        {"files": [APP, {**STYLE, "path": "src/App.jsx/style.css"}]},
        {"files": [APP, {**STYLE, "content": sensitive}]},
        {"files": [{**APP, "content": "a" * 40_001}]},
        {"files": [{**APP, "content": "a" * 30_001}, {**STYLE, "content": "a" * 30_000}]},
        {"files": [APP] + [{"path": f"a{i}.js", "content": ""} for i in range(12)]},
        {"active": "different.js"}, {"instruction": "  "}, {"instruction": "a" * 4001},
        {"instruction": sensitive}, {"diagnostic": "a" * 1001}, {"diagnostic": sensitive},
        {"history": [turn] * 7}, {"history": [{**turn, "content": "a" * 2001}]},
        {"history": [{**turn, "content": sensitive}]}, {"history": [{**turn, "role": "system"}]},
        {"model": "custom"}, {"validation_error": sensitive}, {"action": "publish"},
        {"action": "fix", "instruction": ""}, {"action": "edit", "history": [turn]},
    ]:
        response = client.post(url, headers=auth, json={**CHAT, **update})
        assert response.status_code == 422
        assert "private-sample" not in response.text
    for path in [
        "../x.js", "backend/x.js", ".env.js", "src/.hidden.jsx", "src/server/config.ts", "src/a.py",
        "secret.json", "pkg/credentials.js", "service-account.json", "node_modules/react/index.js",
        "src/CON.js", "package-lock.json", "npm-shrinkwrap.json", "src/github_pat_" + "a" * 22 + ".js",
    ]:
        body = {**CHAT, "files": [APP, {**STYLE, "path": path}]}
        assert client.post(url, headers=auth, json=body).status_code == 422
    mock_ai.assert_not_called()


def test_unsafe_or_invalid_outputs_reject_entire_proposal(client, url, auth, mock_ai):
    for reply in [
        "truncated", "[]", '{"changes": [', json.dumps({"message": "empty"}),
        json.dumps({**ANSWER, "changes": []}), json.dumps({**ANSWER, "findings": [FINDING]}),
        json.dumps({**ANSWER, "changes": [{"path": f"{i}.js", "content": "1"} for i in range(7)]}),
        *[json.dumps({**ANSWER, "changes": [*CHANGES, bad]}) for bad in [
            APP, {**STYLE, "path": "src/App.jsx/nested.js"}, {**STYLE, "path": "src/APP.jsx"},
            {**APP, "path": "server/other.js"}, {**APP, "path": ".env"}, {**APP, "path": "../x.js"},
            {"path": "src/file.js", "content": "\0"}, {"path": "a.js", "content": "\ud800"},
            {"path": "a.js", "content": " "}, {"path": "a.js", "content": "a" * 40_001},
            {"path": "src/new.js", "edits": [{"before": "a", "after": "b"}]},
            {"path": "new.js", "content": "a", "extra": True},
        ]],
        *[json.dumps({**ANSWER, "changes": [{"path": APP["path"], "edits": edits}]}) for edits in [
            [], [{"before": "absent", "after": "b"}], [{"before": "h1", "after": "h2"}],
            [{"before": "Draft", "after": "Title"}, {"before": ">Draft", "after": ">Modified"}],
        ]],
    ]:
        mock_ai.return_value = reply
        response = client.post(url, headers=auth, json=EDIT)
        assert response.status_code == 503
        assert response.json()["code"] == "ai_incomplete"


def test_model_cannot_inject_code_into_tests_or_change_review_scope(client, url, auth, mock_ai):
    for action, fields in [
        ("tests", {"tests": []}), ("tests", {"tests": [CHECK] * 13}),
        ("tests", {"tests": [CHECK, {"action": "run", "selector": "body", "code": "1"}]}),
        ("tests", {"tests": [{**CHECK, "script": "return 1"}]}),
        ("tests", {"tests": [{**CHECK, "text": ""}]}),
        ("tests", {"tests": [{**CHECK, "selector": "a" * 161}]}),
        ("review", {"findings": [{**FINDING, "path": "unselected.js"}]}),
        ("review", {"findings": [{**FINDING, "line": 4}]}),
        ("review", {"findings": [], "changes": CHANGES}),
        ("review", {"findings": [], "tests": [CHECK]}),
    ]:
        mock_ai.return_value = json.dumps({"message": "Response", **fields})
        response = client.post(url, headers=auth, json={**CONTEXT, "action": action})
        assert response.status_code == 503
        assert response.json()["code"] == "ai_incomplete"


def test_credentials_rechecked_after_json_decoding(client, url, auth, mock_ai):
    secret = 'const apiKey = "private-sample";'
    for body, reply in [
        (CHAT, secret),
        (EDIT, json.dumps({**ANSWER, "changes": [{**APP, "content": secret}]})),
        (FIX, json.dumps({**ANSWER, "changes": [
            {"path": APP["path"], "edits": [{"before": "Draft", "after": secret}]}
        ]})),
    ]:
        mock_ai.return_value = reply
        response = client.post(url, headers=auth, json=body)
        assert response.status_code == 503
        assert response.json()["code"] == "ai_blocked"
        assert "private-sample" not in response.text


def test_free_tier_and_per_attempt_quota_apply_to_retry(client, url, auth, monkeypatch):
    monkeypatch.setenv("AI_DAILY_REQUEST_LIMIT", "2")
    monkeypatch.setenv("GROQ_API_KEY", "local-only")
    monkeypatch.setattr(ai_provider, "get_client", lambda: None)
    calls = []

    def provider(_, key, system, prompt):
        calls.append((system, json.loads(prompt)))
        return json.dumps(ANSWER)

    monkeypatch.setattr(ai_provider, "PROVIDERS", (
        ("GROQ", lambda *_: pytest.fail("unconfirmed account")), ("OPENROUTER", provider)
    ))
    assert client.post(url, headers=auth, json=FIX).json()["code"] == "ai_free_tier_unconfirmed"
    monkeypatch.setenv("OPENROUTER_API_KEY", "local-only")
    retry = {**FIX, "validation_error": "tests"}
    for request in (FIX, retry):
        assert client.post(url, headers=auth, json=request).status_code == 200
    assert calls[0][0] != calls[1][0]
    assert [call[1] for call in calls] == [FIX, retry]
    assert client.get("/quota", headers=auth).json()["remaining"] == 0
    assert client.post(url, headers=auth, json=CHAT).status_code == 429
    assert len(calls) == 2
