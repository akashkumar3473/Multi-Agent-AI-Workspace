"""Use disposable data, a generated signing key and fake providers for every test."""

import os
import secrets
import tempfile
from pathlib import Path
from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url

# Configure isolation before importing any app module. A PostgreSQL test URL
# receives a unique schema, so no application tables are created or truncated.
_temp = tempfile.TemporaryDirectory()
_schema = "workspace_test_" + secrets.token_hex(8)
_pg_url = os.getenv("TEST_DATABASE_URL")
if _pg_url:
    url = make_url(_pg_url)
    if url.get_backend_name() != "postgresql":
        raise RuntimeError("TEST_DATABASE_URL must identify disposable PostgreSQL")
    url = url.update_query_dict({"options": f"-csearch_path={_schema}"})
    os.environ["DATABASE_URL"] = url.render_as_string(hide_password=False)
else:
    os.environ["DATABASE_URL"] = f"sqlite:///{Path(_temp.name, 'tests.db').as_posix()}"
os.environ["SECRET_KEY"] = secrets.token_hex(48)
os.environ["ALGORITHM"] = "HS256"
os.environ["CORS_ORIGINS"] = "http://localhost:5173"
os.environ["PYTHON_DOTENV_DISABLED"] = "1"
os.environ.pop("AI_DAILY_REQUEST_LIMIT", None)
for provider in ("GEMINI", "GROQ", "OPENROUTER", "OPENAI", "DEEPSEEK"):
    os.environ.pop(provider + "_API_KEY", None)
    os.environ.pop(provider + "_FREE_TIER_CONFIRMED", None)

from database.database import Base, SessionLocal, engine  # noqa: E402
from main import app  # noqa: E402
from models.user import User  # noqa: E402
from services import ai_provider  # noqa: E402
from utils.jwt_handler import create_access_token  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def isolated_database():
    if engine.url != make_url(os.environ["DATABASE_URL"]):
        raise RuntimeError("Refusing to test against a preconfigured database")
    if _pg_url:
        admin = create_engine(_pg_url, hide_parameters=True)
        with admin.begin() as connection:
            connection.exec_driver_sql(f"CREATE SCHEMA {_schema}")
    try:
        if _pg_url:
            with engine.connect() as connection:
                assert connection.exec_driver_sql("SELECT current_schema()").scalar() == _schema
        Base.metadata.create_all(bind=engine)
        yield
    finally:
        engine.dispose()
        if _pg_url:
            with admin.begin() as connection:
                connection.exec_driver_sql(f"DROP SCHEMA {_schema} CASCADE")
            admin.dispose()
        _temp.cleanup()


@pytest.fixture(autouse=True)
def clean_database(isolated_database):
    with engine.begin() as connection:
        for table in reversed(Base.metadata.sorted_tables):
            connection.execute(table.delete())


@pytest.fixture
def mock_ai(monkeypatch):
    fake = Mock(return_value="Mock assistant response")
    monkeypatch.setenv("GEMINI_API_KEY", "local-test-only")
    monkeypatch.setenv("GEMINI_FREE_TIER_CONFIRMED", "true")
    monkeypatch.setattr(ai_provider, "get_client", lambda: pytest.fail("unexpected provider call"))
    monkeypatch.setattr(ai_provider, "ask_ai", fake)
    return fake


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def db():
    with SessionLocal() as session:
        yield session


def headers_for(db, name):
    user = User(name=name, email=f"{name}@example.com", password="unused")
    db.add(user)
    db.flush()
    token = create_access_token({"user_id": user.id, "email": user.email})
    db.commit()
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def auth(db):
    return headers_for(db, "owner")


@pytest.fixture
def other_auth(db):
    return headers_for(db, "other")


@pytest.fixture
def project_id(client, auth):
    response = client.post(
        "/projects/create",
        headers=auth,
        json={"title": "Example", "description": "Create a simple expense tracker."},
    )
    assert response.status_code == 200
    return response.json()["project_id"]
