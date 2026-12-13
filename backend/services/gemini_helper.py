import os
from urllib.parse import quote

import httpx


def ask_gemini(client: httpx.Client, key: str, system: str, prompt: str) -> str:
    model = quote(os.getenv("GEMINI_MODEL") or "gemini-3.5-flash-lite", safe="")
    response = client.post(
        f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
        headers={"x-goog-api-key": key},
        json={
            "systemInstruction": {"parts": [{"text": system}]},
            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {"maxOutputTokens": 8192},
        },
    )
    response.raise_for_status()
    candidate = response.json()["candidates"][0]
    if candidate.get("finishReason") != "STOP":
        raise ValueError("Incomplete Gemini response")
    parts = candidate["content"]["parts"]
    return "".join(part.get("text", "") for part in parts if not part.get("thought"))
