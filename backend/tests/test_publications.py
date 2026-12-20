import re

import pytest

from models.agent_output import AgentOutput
from models.publication import Publication

EMPTY = {"slug": None, "revision": None, "source_id": None, "published_at": None}
BUNDLE = {"markup": "<h1>First</h1>", "modules": [], "styles": [], "scripts": []}
PUBLISH = {"revision": 1, "source_id": None, "bundle": BUNDLE}


def save(client, auth, project_id, revision=0, markup=BUNDLE["markup"]):
    files = [
        {"path": "index.html", "content": markup},
        {"path": "backend/other.js", "content": "private backend"},
        {"path": ".env", "content": "SECRET=private"},
    ]
    result = client.post(
        f"/studio/{project_id}/save", headers=auth,
        json={"revision": revision, "source_id": None, "files": files},
    )
    assert result.status_code == 200


def test_owner_controls_a_frozen_public_copy(client, auth, other_auth, project_id, db):
    url = f"/studio/{project_id}/publication"
    save(client, auth, project_id)
    assert client.get(url, headers=auth).json() == EMPTY
    status = client.post(url, headers=auth, json=PUBLISH).json()
    assert re.fullmatch(r"[A-Za-z0-9_-]{32}", status["slug"])
    assert status["revision"] == 1
    assert status["source_id"] is None
    assert status["published_at"].endswith("Z")
    assert client.get(url, headers=auth).json() == status
    for method in ("GET", "DELETE", "POST"):
        for headers, expected in [({}, 401), (other_auth, 404)]:
            response = client.request(
                method, url, json=PUBLISH if method == "POST" else None, headers=headers
            )
            assert response.status_code == expected

    link = "/sites/" + status["slug"]
    public = client.get(link)
    assert public.json() == BUNDLE
    assert public.headers["content-type"] == "application/json"
    assert public.headers["x-content-type-options"] == "nosniff"
    assert "no-store" in public.headers["cache-control"]
    second = {**BUNDLE, "markup": "<h1>Second</h1>"}
    save(client, auth, project_id, 1, second["markup"])
    assert client.get(link).json() == BUNDLE
    updated = {**PUBLISH, "revision": 2, "bundle": second}
    assert client.post(url, headers=auth, json=updated).json()["slug"] == status["slug"]
    assert client.post(url, headers=auth, json=PUBLISH).status_code == 409
    assert client.get(link).json() == second
    assert db.query(Publication).count() == 1
    db.close()

    assert client.delete(url, headers=auth).json() == EMPTY
    assert client.get(url, headers=auth).json() == EMPTY
    replaced = client.post(url, headers=auth, json=updated).json()
    assert replaced["slug"] != status["slug"]
    assert client.get(link).status_code == 404
    assert client.delete(f"/projects/delete/{project_id}", headers=auth).status_code == 200
    assert client.get("/sites/" + replaced["slug"]).status_code == 404
    assert db.get(Publication, project_id) is None


def test_latest_generated_or_saved_sources_only(client, auth, project_id, db):
    url = f"/studio/{project_id}/publication"

    def generate():
        row = AgentOutput(
            project_id=project_id, agent_name="Coding Agent",
            output="FILE: index.html\n<h1>First</h1>",
        )
        db.add(row)
        db.flush()
        source_id = row.id
        db.commit()
        return source_id

    request = {**PUBLISH, "revision": 0}
    assert client.post(url, headers=auth, json=request).status_code == 422
    first = {**request, "source_id": generate()}
    latest = {**request, "source_id": generate()}
    assert client.post(url, headers=auth, json=first).status_code == 409
    assert client.get(url, headers=auth).json() == EMPTY
    result = client.post(url, headers=auth, json=latest)
    assert result.json()["source_id"] == latest["source_id"]
    save(client, auth, project_id)
    assert client.post(url, headers=auth, json=latest).status_code == 409
    assert client.post(url, headers=auth, json={**latest, "revision": 1}).status_code == 409
    assert client.post(url, headers=auth, json=PUBLISH).status_code == 200


def test_local_modules_inline_and_styles(client, auth, project_id):
    inline = "frontend/index.html.inline-0.js"
    css, app = "frontend/site.css", "frontend/src/App.tsx"
    files = [
        {"path": "frontend/index.html", "content": "<script>require('./src/App')</script>"},
        {"path": app, "content": 'import "../site.css"'},
        {"path": css, "content": "body { color: red }"},
    ]
    url = f"/studio/{project_id}"
    request = {"files": files, "source_id": None, "revision": 0}
    assert client.post(url + "/save", headers=auth, json=request).status_code == 200
    bundle = {
        "markup": "",
        "styles": [files[-1]["content"]],
        "tailwind": True,
        "scripts": [inline],
        "modules": [
            {"path": css, "code": "", "imports": []},
            {"path": app, "code": "require('../site.css')", "imports": [["../site.css", css]]},
            {"path": inline, "code": "require('./src/App')", "imports": [["./src/App", app]]},
        ],
    }
    status = client.post(url + "/publication", headers=auth, json={**PUBLISH, "bundle": bundle})
    assert client.get("/sites/" + status.json()["slug"]).json() == bundle


@pytest.mark.parametrize("change", [
    {"private": "metadata"},
    {"styles": ["unlisted.css"]},
    {"scripts": ["missing.js"]},
    {"markup": "⚡" * 670_000},
    {"markup": "const token = 'private-key-example'"},
    {"markup": "github_pat_" + "a" * 35},
    {"markup": "-----BEGIN PRIVATE KEY-----"},
    *[
        {"modules": [{"path": path, "code": "", "imports": []}], "scripts": [path]}
        for path in ["backend/other.js", ".env", "../app.js", "missing.js", "src/.env.js",
                     "server/index.js", "frontend/secrets.js", "secret.py"]
    ],
])
def test_reject_invalid_bundles(client, auth, project_id, change):
    save(client, auth, project_id)
    url = f"/studio/{project_id}/publication"
    body = {**PUBLISH, "bundle": {**BUNDLE, **change}}
    reply = client.post(url, headers=auth, json=body)
    assert reply.status_code == 422
    assert "private-key-example" not in reply.text
    assert client.get(url, headers=auth).json() == EMPTY
