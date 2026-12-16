import httpx
from services.provider_errors import BlockedResponse, IncompleteResponse


def ask_gemini(client: httpx.Client, key: str, system: str, prompt: str) -> str:
    response = client.post(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
        headers={"x-goog-api-key": key},
        json={
            "systemInstruction": {"parts": [{"text": system}]},
            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {"maxOutputTokens": 8192},
        },
    )
    response.raise_for_status()
    body = response.json()
    if body.get("promptFeedback", {}).get("blockReason"):
        raise BlockedResponse()
    candidate = body["candidates"][0]
    if candidate.get("finishReason") in {"SAFETY", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII", "RECITATION"}:
        raise BlockedResponse()
    if candidate.get("finishReason") != "STOP":
        raise IncompleteResponse()
    parts = candidate["content"]["parts"]
    return "".join(part.get("text", "") for part in parts if not part.get("thought"))
