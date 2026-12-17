"""Text-only AI provider boundary. Nothing in a generated reply is executed."""

import logging
import os
import random
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from hashlib import sha256
from math import ceil, isfinite
from threading import Lock
from time import monotonic, sleep

import httpx
from services.ai_context import before_attempt, on_retry
from services.free_chat import ask_groq, ask_openrouter
from services.gemini_helper import ask_gemini
from services.provider_errors import BlockedResponse, IncompleteResponse

logger = logging.getLogger(__name__)
PROVIDERS = (
    ("GEMINI", ask_gemini),
    ("GROQ", ask_groq),
    ("OPENROUTER", ask_openrouter),
)
RETRY_DELAYS = (2, 4, 8)
RETRY_STATUSES = {408, 429, 500, 502, 503, 504}
DEFAULT_COOLDOWN = 30
MAX_COOLDOWN = 24 * 60 * 60
HTTP_CODES = {
    401: "ai_access_denied",
    403: "ai_access_denied",
    402: "ai_billing_required",
    404: "ai_model_unavailable",
    408: "ai_timeout",
    429: "ai_rate_limited",
}
_client: httpx.Client | None = None
_client_lock = Lock()
_cooldown_lock = Lock()
_cooldowns: dict[str, tuple[bytes, float]] = {}


class ProviderError(Exception):
    """A request failed without a usable reply. Never include upstream content."""

    def __init__(
        self,
        message: str = "AI service unavailable",
        *,
        code: str = "ai_unavailable",
        retry_after: int | None = None,
    ):
        super().__init__(message)
        self.code = code
        self.retry_after = retry_after


def require_providers():
    """Check configuration and known limits before a workflow claims a project."""
    configured = []
    unconfirmed = False
    for name, provider in PROVIDERS:
        key = os.getenv(f"{name}_API_KEY", "").strip()
        if not key:
            continue
        # Gemini and Groq price the same model differently according to account tier.
        if name != "OPENROUTER" and os.getenv(
            f"{name}_FREE_TIER_CONFIRMED", ""
        ).strip().lower() != "true":
            unconfirmed = True
            continue
        configured.append((name, provider, key))
    if not configured:
        raise ProviderError(code="ai_free_tier_unconfirmed" if unconfirmed else "ai_not_configured")
    _check_cooldowns(configured)
    return configured


def get_client() -> httpx.Client:
    global _client
    with _client_lock:
        if _client is None:
            _client = httpx.Client(
                timeout=httpx.Timeout(30, connect=3, write=5, pool=3),
                # Keep all retry decisions and attempt limits in ask_ai.
                transport=httpx.HTTPTransport(
                    retries=0, limits=httpx.Limits(max_connections=12, max_keepalive_connections=6)
                ),
            )
        return _client


def close_client() -> None:
    global _client
    with _client_lock:
        if _client is not None:
            _client.close()
            _client = None
    with _cooldown_lock:
        _cooldowns.clear()


def _cooldown_until(name: str, key: str, seconds: float = 0) -> float:
    """Read or extend a process-local 429 cooldown. Keep one fingerprint per provider."""
    fingerprint = sha256(key.encode()).digest()
    with _cooldown_lock:
        now = monotonic()
        previous, until = _cooldowns.get(name, (None, 0))
        if previous != fingerprint or until <= now:
            until = 0
        if seconds > 0:
            # Parallel responses can arrive out of order. Respect the longest wait.
            until = max(until, now + min(seconds, MAX_COOLDOWN))
            _cooldowns[name] = (fingerprint, until)
        return until


def _check_cooldowns(providers) -> None:
    # A zero deadline means at least one route is available.
    earliest = min(_cooldown_until(name, key) for name, _, key in providers)
    remaining = ceil(earliest - monotonic())
    if remaining > 0:
        raise ProviderError(code="ai_rate_limited", retry_after=remaining)


def _retry_after(response: httpx.Response) -> float:
    value = response.headers.get("Retry-After")
    if not value:
        return 0
    try:
        seconds = float(value)
        return max(0, seconds) if isfinite(seconds) else 0
    except ValueError:
        try:
            when = parsedate_to_datetime(value)
            return max(0, (when - datetime.now(timezone.utc)).total_seconds())
        except (TypeError, ValueError, OverflowError):
            return 0


def ask_ai(prompt: str, *, system: str = "You are CodeForge AI, a software assistant.") -> str:
    # Share three retries across all providers for this agent. Never retry the
    # entire workflow, and leave time for backups after a slow provider.
    retry = 0
    retry_deadline = monotonic() + 18
    failures = set()
    providers = require_providers()
    for index, (name, provider, key) in enumerate(providers):
        while True:
            if _cooldown_until(name, key):
                code = "ai_rate_limited"
                break
            code = "ai_unavailable"
            transient = False
            retry_after = 0
            # A skipped provider must never cost a quota slot. Keep quota and
            # progress errors outside the response parsing exception handlers.
            before_attempt(name, retry)
            try:
                result = provider(get_client(), key, system, prompt)
                if isinstance(result, str) and result.strip():
                    return result
                logger.warning("%s returned no text", name)
            except BlockedResponse:
                raise ProviderError(code="ai_blocked") from None
            except IncompleteResponse:
                code = "ai_incomplete"
                logger.warning("%s returned an incomplete response", name)
            except httpx.HTTPStatusError as error:
                status = error.response.status_code
                logger.warning("%s returned HTTP %d", name, status)
                code = HTTP_CODES.get(status, code)
                # Prefer a different free quota over repeatedly hitting a capped provider.
                transient = status in RETRY_STATUSES and not (
                    status == 429 and index + 1 < len(providers)
                )
                retry_after = _retry_after(error.response)
            except httpx.RequestError as error:
                if isinstance(error, httpx.TimeoutException):
                    code = "ai_timeout"
                transient = isinstance(
                    error, (httpx.TimeoutException, httpx.NetworkError, httpx.RemoteProtocolError)
                )
                logger.warning("%s request failed (%s)", name, type(error).__name__)
            except (ValueError, KeyError, IndexError, TypeError, AttributeError) as error:
                logger.warning("%s invalid response (%s)", name, type(error).__name__)

            delay = 0
            if transient and retry < len(RETRY_DELAYS):
                delay = max(RETRY_DELAYS[retry], retry_after) + random.uniform(0, 0.25)
                if monotonic() + delay > retry_deadline:
                    delay = 0
            if code == "ai_rate_limited":
                _cooldown_until(name, key, retry_after or delay or DEFAULT_COOLDOWN)
            if not delay:
                break  # Skip to a different provider rather than ignoring a long Retry-After.
            retry += 1
            logger.info("%s retry %d in %.2fs", name, retry, delay)
            on_retry(name, retry, delay)
            sleep(delay)

        failures.add(code)

    code = failures.pop() if len(failures) == 1 else "ai_unavailable"
    if code == "ai_rate_limited":
        _check_cooldowns(providers)
    raise ProviderError(code=code)
