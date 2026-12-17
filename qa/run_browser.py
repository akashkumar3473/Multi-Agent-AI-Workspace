"""Serve the production build over loopback with an isolated real backend and fake model."""

import os
import secrets
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

import httpx
import uvicorn
from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

here = Path(__file__).resolve().parent
repo = here.parent
sys.path.insert(0, str(repo / "backend"))
tmp = tempfile.TemporaryDirectory()
os.environ.update(
    PYTHON_DOTENV_DISABLED="1",
    ALGORITHM="HS256",
    AI_DAILY_REQUEST_LIMIT="25",
    SECRET_KEY=secrets.token_hex(42),
    DATABASE_URL="sqlite:///" + (Path(tmp.name) / "web.db").as_posix(),
)
for name in ["GEMINI", "GROQ", "OPENROUTER", "OPENAI", "DEEPSEEK"]:
    os.environ.pop(name + "_API_KEY", None)
import main  # noqa: E402
from services import ai_provider  # noqa: E402

research_failed = threading.Event()
architecture_generated = threading.Event()
coding_retried = threading.Event()


def offline(request):
    raise AssertionError("Browser tests must never call external AI providers")


def fake(client, key, system, prompt):
    if "RETRY_DEMO" in prompt and "full-stack" in system and not coding_retried.is_set():
        coding_retried.set()
        httpx.Response(
            503, request=httpx.Request("POST", "https://test.invalid"), headers={"Retry-After": "5"}
        ).raise_for_status()
    if "RESUME_DEMO" in prompt:
        if "software analyst" in system and not research_failed.is_set():
            research_failed.set()
            raise ai_provider.ProviderError()
        if "software architect" in system:
            assert not architecture_generated.is_set(), "Resume repeated a saved agent"
            architecture_generated.set()
    if "FAIL_DEMO" in prompt:
        raise ai_provider.ProviderError()
    if "TITLE:" in system:
        return (
            "TITLE: Calendar launch\nUse a separate calendar for each team.\n\n"
            "```python\nprint('Tuesday')\n```"
        )
    if "full-stack" in system:
        return "FILE: backend/main.py\nfrom fastapi import FastAPI\napp = FastAPI()"
    time.sleep(0.2)
    return "## Team calendar\n\nThe team shares a weekly calendar.\n\n- Review availability\n- Confirm timezone settings\n\n![No external tracking](https://untrusted.invalid/image.png)"


os.environ["GEMINI_API_KEY"] = "local-browser-test-only"
os.environ["GEMINI_FREE_TIER_CONFIRMED"] = "true"
# Exercise the real retry, usage and progress paths without external calls.
ai_provider._client = httpx.Client(transport=httpx.MockTransport(offline))
ai_provider.PROVIDERS = (("GEMINI", fake),)
dist = repo / "frontend/dist"
app = FastAPI(lifespan=main.lifespan)
app.mount("/api", main.app)
app.mount("/assets", StaticFiles(directory=dist / "assets"))


@app.get("/favicon.svg")
def favicon():
    return FileResponse(dist / "favicon.svg")


@app.get("/{route:path}")
def index(route: str):
    return FileResponse(dist / "index.html")


server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=0))
thread = threading.Thread(target=server.run, daemon=True)
thread.start()
try:
    for _ in range(200):
        if server.started:
            break
        time.sleep(0.1)
    assert server.started
    port = server.servers[0].sockets[0].getsockname()[1]
    rc = subprocess.call(["node", str(here / "smoke.mjs"), str(port)], cwd=tmp.name)
finally:
    server.should_exit = True
    thread.join(10)
    tmp.cleanup()
sys.exit(rc)
