from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from threading import Barrier

import pytest
from sqlalchemy import event

from models.agent_output import AgentOutput
from models.studio import StudioSnapshot, StudioVersion


def generate(db, project_id, content):
    output = AgentOutput(
        project_id=project_id, agent_name="Coding Agent", output=f"FILE: index.html\n{content}"
    )
    db.add(output)
    db.flush()
    source_id = output.id
    db.commit()
    return source_id


def save(revision, content, source_id=None):
    return {
        "revision": revision,
        "source_id": source_id,
        "files": [{"path": "index.html", "content": content}],
    }


def test_versions_are_private_and_scoped(client, auth, other_auth, project_id):
    url = f"/studio/{project_id}"
    assert client.get(url + "/versions", headers=auth).json() == []
    assert client.get(url + "/versions/0", headers=auth).status_code == 404
    assert client.post(url + "/save", headers=auth, json=save(0, "private")).status_code == 200
    for path in ("/versions", "/versions/1"):
        assert client.get(url + path).status_code == 401
        assert client.get(url + path, headers=other_auth).status_code == 404
        assert "no-store" in client.get(url + path, headers=auth).headers["cache-control"]
    assert client.get(url + "/versions/0", headers=auth).status_code == 404
    assert client.get(url + "/versions/2", headers=auth).status_code == 404
    assert client.get(url + "/versions/-1", headers=auth).status_code == 422


def test_original_is_frozen_and_restore_creates_a_new_version(client, db, auth, project_id):
    url = f"/studio/{project_id}"
    first = generate(db, project_id, "<h1>Original</h1>")
    generated = client.get(url, headers=auth).json()
    original = {"revision": 0, "created_at": None, "file_count": 1, "source_id": first}
    assert client.get(url + "/versions", headers=auth).json() == [original]
    assert client.get(url + "/versions/0", headers=auth).json() == generated
    latest = generate(db, project_id, "<h1>Changed</h1>")
    changed = save(0, "Edited ⚡", first)
    edited = client.post(url + "/save", headers=auth, json=changed).json()
    assert edited["revision"] == 1
    previous = client.get(url + "/versions/0", headers=auth).json()
    assert previous == {**generated, "latest_id": latest}
    assert client.get(url + "/versions/1", headers=auth).json() == edited
    restore = {"revision": 1, "files": previous["files"], "source_id": previous["source_id"]}
    restored = client.post(url + "/save", headers=auth, json=restore).json()
    assert restored == {**previous, "revision": 2}
    assert client.post(url + "/save", headers=auth, json=restore).status_code == 409
    assert client.get(url + "/versions/1", headers=auth).json() == edited
    assert client.get(url + "/versions/2", headers=auth).json() == restored
    history = client.get(url + "/versions", headers=auth).json()
    assert [item["revision"] for item in history] == [2, 1, 0]
    assert history[-1] == original
    for item in history[:2]:
        assert item["source_id"] == first
        assert item["file_count"] == 1
        saved_at = datetime.fromisoformat(item["created_at"].replace("Z", "+00:00"))
        assert saved_at.utcoffset() == timedelta()
        assert "files" not in item


def test_legacy_history_survives_concurrent_first_edits(client, db, auth, project_id):
    url = f"/studio/{project_id}"
    legacy = save(7, "Saved before history existed")
    db.add(StudioSnapshot(project_id=project_id, **legacy))
    db.commit()
    expected = {**legacy, "title": "Example", "latest_id": None}
    assert client.get(url + "/versions/7", headers=auth).json() == expected
    assert client.get(url + "/versions", headers=auth).json() == [
        {"revision": 7, "created_at": None, "file_count": 1, "source_id": None}
    ]
    start = Barrier(2, timeout=10)

    def attempt(text):
        start.wait()
        return client.post(url + "/save", headers=auth, json=save(7, text))

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(attempt, ["left", "right"]))
    assert sorted(response.status_code for response in results) == [200, 409]
    winner = next(response.json() for response in results if response.status_code == 200)
    assert client.get(url, headers=auth).json() == winner
    assert client.get(url + "/versions/8", headers=auth).json() == winner
    assert client.get(url + "/versions/7", headers=auth).json() == expected
    assert client.get(url + "/versions/6", headers=auth).status_code == 404


def test_retention_is_per_project_and_deletion_cascades(client, db, auth, project_id):
    url = f"/studio/{project_id}"
    other = client.post(
        "/projects/create", headers=auth, json={"title": "Other", "description": "Other project"}
    ).json()["project_id"]
    other_url = f"/studio/{other}"
    clear = {"revision": 0, "source_id": None, "files": []}
    assert client.post(other_url + "/save", headers=auth, json=clear).status_code == 200
    for revision in range(22):
        response = client.post(url + "/save", headers=auth, json=save(revision, str(revision)))
        assert response.status_code == 200
    rows = client.get(url + "/versions", headers=auth).json()
    assert [row["revision"] for row in rows] == list(range(22, 2, -1))
    assert client.get(url + "/versions/2", headers=auth).status_code == 404
    assert client.get(url + "/versions/3", headers=auth).json()["files"][0]["content"] == "2"
    assert db.query(StudioVersion).filter_by(project_id=project_id).count() == 20
    db.close()
    assert client.delete(f"/projects/delete/{project_id}", headers=auth).status_code == 200
    assert db.query(StudioVersion).filter_by(project_id=project_id).count() == 0
    assert client.get(other_url + "/versions/1", headers=auth).json()["files"] == []


def test_failed_version_insert_rolls_back_working_copy(client, auth, project_id):
    url = f"/studio/{project_id}"
    before = client.post(url + "/save", headers=auth, json=save(0, "keep")).json()

    def fail_insert(*_):
        raise RuntimeError("Simulated version insert failure")

    event.listen(StudioVersion, "before_insert", fail_insert)
    try:
        with pytest.raises(RuntimeError, match="Simulated version insert failure"):
            client.post(url + "/save", headers=auth, json=save(1, "discard"))
    finally:
        event.remove(StudioVersion, "before_insert", fail_insert)
    assert client.get(url, headers=auth).json() == before
    assert client.get(url + "/versions/2", headers=auth).status_code == 404
