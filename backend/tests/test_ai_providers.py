"""Mock the HTTP transport to exercise provider adapters without network calls."""

import json
import secrets
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from email.utils import format_datetime
from threading import Barrier

import httpx
import pytest
from models.agent_output import AgentOutput
from models.project import Project
from models.user import User
from services import ai_provider
from services.ai_context import ai_scope
from services.ai_provider import ProviderError, ask_ai
from services.file_generator import generate_file
from services.project_generator import ProjectGenerator
from sqlalchemy import select


@pytest.fixture(autouse=True)
def delays(monkeypatch):
    waits = []
    monkeypatch.setattr(ai_provider, "_cooldowns", {})
    monkeypatch.setattr(ai_provider, "monotonic", lambda: 100 + sum(waits))
    monkeypatch.setattr(ai_provider, "sleep", waits.append)
    monkeypatch.setattr(ai_provider.random, "uniform", lambda *_: 0)
    return waits


@pytest.fixture
def transport(monkeypatch):
    def setup(handler):
        client = httpx.Client(transport=httpx.MockTransport(handler))
        monkeypatch.setattr("services.ai_provider.get_client", lambda: client)
        return client

    return setup


def test_missing_credentials_do_not_attempt_network(monkeypatch):
    # Paid legacy providers are no longer eligible, even with credentials set.
    monkeypatch.setenv("OPENAI_API_KEY", secrets.token_hex())
    monkeypatch.setenv("DEEPSEEK_API_KEY", secrets.token_hex())
    monkeypatch.setattr("services.ai_provider.get_client", lambda: pytest.fail("unexpected call"))
    with pytest.raises(ProviderError) as error:
        ask_ai("request")
    assert error.value.code == "ai_not_configured"


@pytest.mark.parametrize("provider", ["GEMINI", "GROQ"])
def test_paid_or_unconfirmed_accounts_are_skipped(monkeypatch, provider):
    monkeypatch.setenv(provider + "_API_KEY", secrets.token_hex())
    monkeypatch.setenv(provider + "_FREE_TIER_CONFIRMED", "false")
    monkeypatch.setattr(ai_provider, "get_client", lambda: pytest.fail("unexpected call"))
    with pytest.raises(ProviderError) as error:
        ask_ai("request")
    assert error.value.code == "ai_free_tier_unconfirmed"


def chat_reply(text="ok"):
    return httpx.Response(
        200, json={"choices": [{"finish_reason": "stop", "message": {"content": text}}]}
    )


def test_transient_retries_then_two_backups(monkeypatch, transport, delays, caplog):
    keys = {}
    for name in ("GEMINI", "GROQ", "OPENROUTER"):
        keys[name] = secrets.token_hex()
        monkeypatch.setenv(name + "_API_KEY", keys[name])
        monkeypatch.setenv(name + "_MODEL", "expensive-model")
        monkeypatch.setenv(name + "_FREE_TIER_CONFIRMED", "true")
    hosts = []

    def handler(request):
        host = request.url.host
        hosts.append(host)
        body = json.loads(request.content)
        assert "expensive-model" not in str(request.url) + str(body)
        if host == "generativelanguage.googleapis.com":
            assert request.headers["x-goog-api-key"] == keys["GEMINI"]
            assert "authorization" not in request.headers
            assert request.url.path.endswith("gemini-3.5-flash-lite:generateContent")
            return httpx.Response(503, text="private data")
        assert "x-goog-api-key" not in request.headers
        if host == "api.groq.com":
            assert request.headers["Authorization"] == "Bearer " + keys["GROQ"]
            assert body["model"] == "openai/gpt-oss-120b"
            return httpx.Response(429)
        assert host == "openrouter.ai"
        assert request.headers["Authorization"] == "Bearer " + keys["OPENROUTER"]
        assert body["model"] == "openrouter/free"
        assert body["provider"]["max_price"] == {"prompt": 0, "completion": 0, "request": 0}
        assert body["messages"][1]["content"] == "private prompt"
        return chat_reply()

    with transport(handler):
        assert ask_ai("private prompt") == "ok"
    assert hosts == ["generativelanguage.googleapis.com"] * 4 + ["api.groq.com", "openrouter.ai"]
    assert delays == [2, 4, 8]
    for private in [*keys.values(), "private data", "private prompt"]:
        assert private not in caplog.text


@pytest.mark.parametrize("status", [429, 503])
def test_retry_after_and_no_replay_after_success(monkeypatch, transport, delays, status):
    monkeypatch.setenv("OPENROUTER_API_KEY", secrets.token_hex())
    replies = iter([httpx.Response(status, headers={"Retry-After": "5"}), chat_reply()])
    with transport(lambda _: next(replies)):
        assert ask_ai("request") == "ok"
    assert delays == [5]


def test_retries_report_progress_and_skip_quota_on_cooldown(
    monkeypatch, transport, delays, auth, db, client
):
    monkeypatch.setenv("GROQ_API_KEY", secrets.token_hex())
    monkeypatch.setenv("GROQ_FREE_TIER_CONFIRMED", "true")
    monkeypatch.setenv("OPENROUTER_API_KEY", secrets.token_hex())
    replies = iter([
        httpx.Response(503), httpx.Response(429, headers={"Retry-After": "60"}),
        chat_reply("first"), chat_reply("second"), chat_reply("third"),
    ])
    progress = []
    account = db.scalar(select(User.id))
    db.close()
    with transport(lambda _: next(replies)), ai_scope(account, lambda db, *event: progress.append(event)):
        assert ask_ai("request") == "first"
        assert ask_ai("next stage") == "second"
        assert delays == [2]
        delays.append(60)  # Advance the clock past Groq's cooldown.
        assert ask_ai("final stage") == "third"
    assert client.get("/quota", headers=auth).json()["used"] == 5
    assert progress == [
        ("GROQ", 0, None), ("GROQ", 1, 2), ("GROQ", 1, None),
        ("OPENROUTER", 1, None), ("OPENROUTER", 0, None), ("GROQ", 0, None),
    ]


def test_hooks_cannot_be_swallowed_as_invalid_responses(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", secrets.token_hex())
    monkeypatch.setattr(ai_provider, "get_client", lambda: pytest.fail("unexpected request"))

    def fail(name, retry):
        raise ValueError("reservation failed")

    monkeypatch.setattr(ai_provider, "before_attempt", fail)
    with pytest.raises(ValueError, match="reservation failed"):
        ask_ai("request")


def test_all_providers_limited_use_earliest_deadline_and_allow_new_key(
    monkeypatch, transport, delays
):
    key = secrets.token_hex()
    monkeypatch.setenv("GROQ_API_KEY", secrets.token_hex())
    monkeypatch.setenv("GROQ_FREE_TIER_CONFIRMED", "true")
    monkeypatch.setenv("OPENROUTER_API_KEY", key)

    class Clock(datetime):
        @classmethod
        def now(cls, tz=None):
            return cls(2026, 1, 1, tzinfo=tz)

    monkeypatch.setattr(ai_provider, "datetime", Clock)
    later = format_datetime(Clock.now(timezone.utc) + timedelta(seconds=40), usegmt=True)
    replies = iter([
        httpx.Response(429, headers={"Retry-After": later}),
        httpx.Response(429, headers={"Retry-After": "100"}),
        chat_reply(),
    ])
    with transport(lambda _: next(replies)):
        with pytest.raises(ProviderError) as first:
            ask_ai("request")
        assert first.value.code == "ai_rate_limited"
        assert first.value.retry_after == 40
        assert key not in repr(ai_provider._cooldowns)
        assert not delays
        delays.append(2.5)
        with pytest.raises(ProviderError) as second:
            ask_ai("still blocked")
        assert second.value.retry_after == 38
        monkeypatch.setenv("OPENROUTER_API_KEY", secrets.token_hex())
        assert ask_ai("new credential") == "ok"


@pytest.mark.parametrize("header", ["NaN", "invalid-date", "-10", "1e309"])
def test_invalid_rate_limit_hints_use_bounded_backoff(monkeypatch, transport, delays, header):
    monkeypatch.setenv("OPENROUTER_API_KEY", secrets.token_hex())
    with transport(lambda _: httpx.Response(429, headers={"Retry-After": header})):
        with pytest.raises(ProviderError) as exc:
            ask_ai("request")
        assert delays == [2, 4, 8]
        assert exc.value.retry_after == ai_provider.DEFAULT_COOLDOWN


def test_parallel_limits_cannot_shorten_cooldown(monkeypatch, transport):
    monkeypatch.setenv("OPENROUTER_API_KEY", secrets.token_hex())
    overlap = Barrier(2, timeout=5)
    hints = iter(["90", "1e300"])

    def handler(request):
        hint = next(hints)
        overlap.wait()
        return httpx.Response(429, headers={"Retry-After": hint})

    def request():
        with pytest.raises(ProviderError) as exc:
            ask_ai("request")
        return exc.value.retry_after

    with transport(handler), ThreadPoolExecutor(max_workers=2) as pool:
        workers = [pool.submit(request) for _ in range(2)]
        for worker in workers:
            assert worker.result() >= 90
        assert request() == ai_provider.MAX_COOLDOWN


@pytest.mark.parametrize("status", [400, 401, 402, 403, 404, 413, 429, 503])
def test_fail_fast_or_long_retry_after(monkeypatch, transport, delays, status):
    monkeypatch.setenv("OPENROUTER_API_KEY", secrets.token_hex())
    calls = []

    def handler(request):
        calls.append(request.url.host)
        return httpx.Response(status, headers={"Retry-After": "900"})

    with transport(handler), pytest.raises(ProviderError):
        ask_ai("request")
    assert calls == ["openrouter.ai"]
    assert not delays


def test_explicit_filter_stops_fallback(monkeypatch, transport):
    monkeypatch.setenv("GEMINI_API_KEY", secrets.token_hex())
    monkeypatch.setenv("GEMINI_FREE_TIER_CONFIRMED", "true")
    monkeypatch.setenv("OPENROUTER_API_KEY", secrets.token_hex())

    def handler(request):
        assert request.url.host == "generativelanguage.googleapis.com"
        return httpx.Response(200, json={"promptFeedback": {"blockReason": "SAFETY"}})

    with transport(handler), pytest.raises(ProviderError) as error:
        ask_ai("request")
    assert error.value.code == "ai_blocked"


@pytest.fixture
def provider_workflow(monkeypatch, client, auth, project_id):
    # Exercise real dispatch while keeping all provider traffic inside the test.
    monkeypatch.setattr(ai_provider, "get_client", lambda: pytest.fail("unexpected provider call"))

    def run():
        return client.post(f"/workflow/run/{project_id}", headers=auth)

    return run


def test_cooldown_preflight_preserves_completed_workflow(
    monkeypatch, provider_workflow, transport, project_id, db, client, auth
):
    monkeypatch.setenv("OPENROUTER_API_KEY", secrets.token_hex())
    project = db.get(Project, project_id)
    project.status = project.workflow_step = "Completed"
    db.commit()
    with transport(lambda _: httpx.Response(429, headers={"Retry-After": "60"})):
        with pytest.raises(ProviderError):
            ask_ai("limited")
    response = provider_workflow()
    assert response.status_code == 503
    assert response.json()["code"] == "ai_rate_limited"
    assert response.json()["retry_after"] == 60
    assert response.headers["Retry-After"] == "60"
    assert client.get("/quota", headers=auth).json()["used"] == 0
    db.refresh(project)
    assert (project.status, project.workflow_step) == ("Completed", "Completed")


@pytest.mark.parametrize(
    ("status", "step"),
    [("Pending", "Pending"), ("Completed", "Completed"), ("Failed", "Research + Architecture")],
)
@pytest.mark.parametrize("credential", [None, "  \t "], ids=["missing", "blank"])
def test_unconfigured_workflow_keeps_project_state(
    monkeypatch, provider_workflow, db, project_id, status, step, credential
):
    if credential is not None:
        monkeypatch.setenv("OPENROUTER_API_KEY", credential)
    project = db.get(Project, project_id)
    project.status, project.workflow_step = status, step
    if status == "Completed":
        db.add(AgentOutput(project_id=project_id, agent_name="Coding Agent", output="prior work"))
    db.commit()

    response = provider_workflow()
    assert response.status_code == 503
    assert response.json()["code"] == "ai_not_configured"
    db.refresh(project)
    assert (project.status, project.workflow_step) == (status, step)
    expected = ["prior work"] if status == "Completed" else []
    assert db.scalars(select(AgentOutput.output)).all() == expected


@pytest.mark.parametrize(
    ("status", "code"),
    [
        (401, "ai_access_denied"),
        (403, "ai_access_denied"),
        (402, "ai_billing_required"),
        (429, "ai_rate_limited"),
        (404, "ai_model_unavailable"),
        (500, "ai_unavailable"),
    ],
)
def test_workflow_reports_safe_provider_failure(
    monkeypatch, provider_workflow, transport, caplog, status, code
):
    key = secrets.token_hex()
    monkeypatch.setenv("OPENROUTER_API_KEY", key)
    with transport(lambda request: httpx.Response(status, text=f"private upstream error {key}")):
        response = provider_workflow()
    assert response.status_code == 503
    assert response.json()["code"] == code
    for private in (key, "private upstream error", "Create a simple expense tracker."):
        assert private not in response.text
        assert private not in caplog.text


def test_provider_timeout_is_safe(monkeypatch, provider_workflow, transport):
    monkeypatch.setenv("OPENROUTER_API_KEY", secrets.token_hex())

    def timeout(request):
        raise httpx.ReadTimeout("private timeout detail", request=request)

    with transport(timeout):
        response = provider_workflow()
    assert response.status_code == 503
    assert response.json()["code"] == "ai_timeout"
    assert "private timeout detail" not in response.text


def test_workflow_retries_after_provider_setup(
    monkeypatch, provider_workflow, transport, db, project_id
):
    assert provider_workflow().json()["code"] == "ai_not_configured"
    key = secrets.token_hex()
    monkeypatch.setenv("OPENROUTER_API_KEY", key)
    calls = []

    def handler(request):
        assert request.headers["Authorization"] == f"Bearer {key}"
        calls.append(request.url.host)
        choice = {"finish_reason": "stop", "message": {"content": "generated output"}}
        return httpx.Response(200, json={"choices": [choice]})

    with transport(handler):
        response = provider_workflow()
    assert response.status_code == 200
    assert calls == ["openrouter.ai"] * 5
    project = db.get(Project, project_id)
    assert (project.status, project.workflow_step) == ("Completed", "Completed")
    assert db.scalars(select(AgentOutput.agent_name).order_by(AgentOutput.id)).all() == [
        "Research Agent",
        "Architect Agent",
        "Coding Agent",
        "Testing Agent",
        "Documentation Agent",
    ]


def test_gemini_skips_private_thoughts(monkeypatch, transport):
    key = secrets.token_hex()
    monkeypatch.setenv("GEMINI_API_KEY", key)
    monkeypatch.setenv("GEMINI_FREE_TIER_CONFIRMED", "true")

    def handler(request):
        assert request.url.host == "generativelanguage.googleapis.com"
        assert request.headers["x-goog-api-key"] == key
        assert key not in str(request.url)
        body = json.loads(request.content)
        assert body["systemInstruction"]["parts"][0]["text"] == "System"
        assert body["contents"][0]["parts"][0]["text"] == "Request"
        return httpx.Response(
            200,
            json={
                "candidates": [
                    {
                        "finishReason": "STOP",
                        "content": {
                            "parts": [{"thought": True, "text": "private"}, {"text": "reply"}]
                        },
                    }
                ]
            },
        )

    with transport(handler):
        assert ask_ai("Request", system="System") == "reply"


def test_fallback_keeps_credentials_separate_and_logs_safe(monkeypatch, transport, caplog):
    keys = {provider: secrets.token_hex() for provider in ("GROQ", "OPENROUTER")}
    monkeypatch.setenv("GROQ_FREE_TIER_CONFIRMED", "true")
    for provider, key in keys.items():
        monkeypatch.setenv(f"{provider}_API_KEY", key)
    calls = []

    def handler(request):
        calls.append(request.url.host)
        if request.url.host == "api.groq.com":
            assert request.headers["Authorization"] == "Bearer " + keys["GROQ"]
            return httpx.Response(401, text=keys["GROQ"])
        assert request.headers["Authorization"] == "Bearer " + keys["OPENROUTER"]
        assert json.loads(request.content)["messages"][0]["role"] == "system"
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "finish_reason": "stop",
                        "message": {"content": "ok"},
                    }
                ]
            },
        )

    with transport(handler):
        assert ask_ai("request") == "ok"
    assert calls == ["api.groq.com", "openrouter.ai"]
    assert all(key not in caplog.text for key in keys.values())


@pytest.mark.parametrize(
    "choice",
    [
        {},
        {"finish_reason": "length", "message": {"content": "cut off"}},
        {"finish_reason": "stop", "message": {"content": "  "}},
    ],
)
def test_no_partial_or_empty_assistant_messages(monkeypatch, transport, choice):
    monkeypatch.setenv("OPENROUTER_API_KEY", secrets.token_hex())
    hosts = []

    def handler(request):
        hosts.append(request.url.host)
        return httpx.Response(200, json={"choices": [choice]})

    with transport(handler), pytest.raises(ProviderError):
        ask_ai("request")
    assert hosts == ["openrouter.ai"]


def test_local_project_generator_is_confined_to_its_directory(tmp_path, monkeypatch, mock_ai):
    monkeypatch.chdir(tmp_path)
    project = ProjectGenerator("Example")
    root = project.create_structure()
    project.write_file("frontend/App.tsx", "example")
    assert (root / "frontend/App.tsx").read_text() == "example"
    with pytest.raises(ValueError):
        ProjectGenerator("../other")
    with pytest.raises(ValueError):
        project.write_file("../other", "example")
    with pytest.raises(ValueError):
        generate_file(str(root), str(tmp_path / "outside"), "request")
    mock_ai.assert_not_called()
