import os

import httpx
from services.openai_helper import chat_completion


def ask_deepseek(client: httpx.Client, key: str, system: str, prompt: str) -> str:
    return chat_completion(
        client,
        "https://api.deepseek.com/chat/completions",
        key,
        os.getenv("DEEPSEEK_MODEL") or "deepseek-flash",
        system,
        prompt,
        thinking={"type": "disabled"},
        max_tokens=8192,
    )
