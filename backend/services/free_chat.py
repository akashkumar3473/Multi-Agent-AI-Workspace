"""Fixed free routing targets. Neither the caller nor a model override can select paid models."""

import httpx
from services.provider_errors import BlockedResponse, IncompleteResponse


def _complete(client, url, key, system, prompt, **options) -> str:
    response = client.post(
        url,
        headers={"Authorization": f"Bearer {key}"},
        json={
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": prompt},
            ],
            **options,
        },
    )
    response.raise_for_status()
    choice = response.json()["choices"][0]
    if choice.get("finish_reason") == "content_filter" or choice.get("message", {}).get("refusal"):
        raise BlockedResponse()
    if choice.get("finish_reason") != "stop":
        raise IncompleteResponse()
    return choice["message"]["content"]


def ask_groq(client: httpx.Client, key: str, system: str, prompt: str) -> str:
    return _complete(
        client, "https://api.groq.com/openai/v1/chat/completions", key, system, prompt,
        model="openai/gpt-oss-120b",
        reasoning_effort="low",
        include_reasoning=False,
        max_completion_tokens=3072,
    )


def ask_openrouter(client: httpx.Client, key: str, system: str, prompt: str) -> str:
    return _complete(
        client, "https://openrouter.ai/api/v1/chat/completions", key, system, prompt,
        model="openrouter/free",
        provider={"max_price": {"prompt": 0, "completion": 0, "request": 0}},
        max_tokens=8192,
    )
