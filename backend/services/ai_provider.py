"""Text-only AI provider boundary. Nothing in a generated reply is executed."""

import logging
import os
from threading import Lock

import httpx
from services.deepseek_helper import ask_deepseek
from services.gemini_helper import ask_gemini
from services.openai_helper import ask_openai

logger = logging.getLogger(__name__)
PROVIDERS = (
    ("GEMINI", ask_gemini),
    ("OPENAI", ask_openai),
    ("DEEPSEEK", ask_deepseek),
)
_client: httpx.Client | None = None
_client_lock = Lock()


class ProviderError(Exception):
    """A request failed without a usable reply. Never include upstream content."""

    def __init__(self, message: str = "AI service unavailable", *, code: str = "ai_unavailable"):
        super().__init__(message)
        self.code = code


def require_providers():
    """Check configuration locally, without sending a prompt or consuming quota."""
    configured = [
        (name, provider, key)
        for name, provider in PROVIDERS
        if (key := os.getenv(f"{name}_API_KEY", "").strip())
    ]
    if not configured:
        raise ProviderError(code="ai_not_configured")
    return configured


def get_client() -> httpx.Client:
    global _client
    with _client_lock:
        if _client is None:
            _client = httpx.Client(
                timeout=httpx.Timeout(30, connect=3, write=5, pool=3),
                # Retry only connection establishment, never replay a submitted completion.
                transport=httpx.HTTPTransport(
                    retries=1, limits=httpx.Limits(max_connections=12, max_keepalive_connections=6)
                ),
            )
        return _client


def close_client() -> None:
    global _client
    with _client_lock:
        if _client is not None:
            _client.close()
            _client = None


def ask_ai(prompt: str, *, system: str = "You are CodeForge AI, a software assistant.") -> str:
    failures = set()
    for name, provider, key in require_providers():
        code = "ai_unavailable"
        try:
            result = provider(get_client(), key, system, prompt)
            if isinstance(result, str) and result.strip():
                return result
            logger.warning("%s returned no text", name)
        except httpx.HTTPStatusError as error:
            status = error.response.status_code
            logger.warning("%s returned HTTP %d", name, status)
            if status in (401, 403):
                code = "ai_access_denied"
            elif status == 429:
                code = "ai_rate_limited"
            elif status == 404:
                code = "ai_model_unavailable"
            elif status == 402:
                code = "ai_billing_required"
        except httpx.TimeoutException:
            logger.warning("%s request timed out", name)
            code = "ai_timeout"
        except (
            httpx.RequestError,
            ValueError,
            KeyError,
            IndexError,
            TypeError,
            AttributeError,
        ) as error:
            logger.warning("%s request failed (%s)", name, type(error).__name__)
        failures.add(code)

    # A mixed set of failures has no single reliable cause to show to the user.
    raise ProviderError(code=failures.pop() if len(failures) == 1 else "ai_unavailable")
