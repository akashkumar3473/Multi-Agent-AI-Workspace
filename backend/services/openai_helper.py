import os

import httpx


def chat_completion(
    client: httpx.Client,
    url: str,
    key: str,
    model: str,
    system: str,
    prompt: str,
    **options,
) -> str:
    response = client.post(
        url,
        headers={"Authorization": f"Bearer {key}"},
        json={
            "model": model,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": prompt},
            ],
            **options,
        },
    )
    response.raise_for_status()
    choice = response.json()["choices"][0]
    if choice.get("finish_reason") != "stop":
        raise ValueError("Incomplete chat response")
    return choice["message"]["content"]


def ask_openai(client: httpx.Client, key: str, system: str, prompt: str) -> str:
    return chat_completion(
        client,
        "https://api.openai.com/v1/chat/completions",
        key,
        os.getenv("OPENAI_MODEL") or "gpt-4.1-mini",
        system,
        prompt,
        max_completion_tokens=8192,
    )
