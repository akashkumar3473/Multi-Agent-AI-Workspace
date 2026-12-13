"""Mock the HTTP transport to exercise provider adapters without network calls."""

import json
import secrets

import httpx
import pytest
from services.ai_provider import ProviderError, ask_ai
from services.file_generator import generate_file
from services.project_generator import ProjectGenerator


@pytest.fixture
def transport(monkeypatch):
    def setup(handler):
        client = httpx.Client(transport=httpx.MockTransport(handler))
        monkeypatch.setattr("services.ai_provider.get_client", lambda: client)
        return client

    return setup


def test_missing_credentials_do_not_attempt_network(monkeypatch):
    monkeypatch.setattr("services.ai_provider.get_client", lambda: pytest.fail("unexpected call"))
    with pytest.raises(ProviderError):
        ask_ai("request")


def test_gemini_skips_private_thoughts(monkeypatch, transport):
    key = secrets.token_hex()
    monkeypatch.setenv("GEMINI_API_KEY", key)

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
    keys = {provider: secrets.token_hex() for provider in ("OPENAI", "DEEPSEEK")}
    for provider, key in keys.items():
        monkeypatch.setenv(f"{provider}_API_KEY", key)
    calls = []

    def handler(request):
        calls.append(request.url.host)
        if request.url.host == "api.openai.com":
            assert request.headers["Authorization"] == "Bearer " + keys["OPENAI"]
            return httpx.Response(401, text=keys["OPENAI"])
        assert request.headers["Authorization"] == "Bearer " + keys["DEEPSEEK"]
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
    assert calls == ["api.openai.com", "api.deepseek.com"]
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
    monkeypatch.setenv("OPENAI_API_KEY", secrets.token_hex())
    hosts = []

    def handler(request):
        hosts.append(request.url.host)
        return httpx.Response(200, json={"choices": [choice]})

    with transport(handler), pytest.raises(ProviderError):
        ask_ai("request")
    assert hosts == ["api.openai.com"]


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
