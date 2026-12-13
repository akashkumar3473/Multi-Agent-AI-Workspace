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
    for name, provider in PROVIDERS:
        key = os.getenv(f"{name}_API_KEY", "").strip()
        if not key:
            continue

        try:
            result = provider(get_client(), key, system, prompt)
            if isinstance(result, str) and result.strip():
                return result
            logger.warning("%s returned no text", name)
        except httpx.HTTPStatusError as error:
            logger.warning("%s returned HTTP %d", name, error.response.status_code)
        except (
            httpx.RequestError,
            ValueError,
            KeyError,
            IndexError,
            TypeError,
            AttributeError,
        ) as error:
            logger.warning("%s request failed (%s)", name, type(error).__name__)

    raise ProviderError("No AI provider returned a usable response")
