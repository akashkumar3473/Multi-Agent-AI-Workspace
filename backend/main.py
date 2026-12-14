import logging
import os
from contextlib import asynccontextmanager

from api import (
    agent,
    agent_output,
    assistant,
    auth,
    chat,
    export,
    project,
    report,
    research,
    stream,
)
from database.database import Base, engine
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from routes import (
    agent_outputs,
    architect,
    coding,
    documentation,
    results,
    testing,
    workflow,
)
from services import ai_provider
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from utils.jwt_handler import validate_jwt_config

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    validate_jwt_config()
    try:
        Base.metadata.create_all(bind=engine)
    except SQLAlchemyError:
        raise RuntimeError(
            "Database setup failed. Check DATABASE_URL and database permissions."
        ) from None
    try:
        yield
    finally:
        ai_provider.close_client()
        engine.dispose()


app = FastAPI(
    title="Multi-Agent AI Workspace",
    description="Multi-agent AI system for code generation and collaboration",
    version="1.0.0",
    lifespan=lifespan,
)

app.include_router(auth.router, prefix="/auth", tags=["Authentication"])
app.include_router(project.router, prefix="/projects", tags=["Projects"])
app.include_router(agent_output.router, prefix="/agent-output", tags=["Agent Output"])
app.include_router(research.router, prefix="/research", tags=["Research Agent"])
app.include_router(architect.router)
app.include_router(coding.router, prefix="/coding", tags=["Coding Agent"])
app.include_router(testing.router, prefix="/testing", tags=["Testing Agent"])
app.include_router(documentation.router, prefix="/documentation", tags=["Documentation Agent"])
app.include_router(workflow.router, prefix="/workflow", tags=["Workflow Engine"])
app.include_router(results.router, prefix="/results", tags=["Results"])
app.include_router(agent_outputs.router, prefix="/outputs", tags=["Agent Outputs"])
app.include_router(report.router)
app.include_router(export.router)
app.include_router(assistant.router)
app.include_router(stream.router)
app.include_router(chat.router)
app.include_router(agent.router)

local_origins = [
    f"http://{host}:{port}" for host in ("localhost", "127.0.0.1") for port in (5173, 4173)
]
origins = os.getenv("CORS_ORIGINS", ",".join(local_origins)).split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip().rstrip("/") for o in origins if o.strip() not in ("", "*")],
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.exception_handler(RequestValidationError)
async def invalid_request(request: Request, exc: RequestValidationError):
    # FastAPI otherwise echoes invalid inputs such as passwords in 422 responses.
    detail = [{key: error[key] for key in ("type", "loc", "msg")} for error in exc.errors()]
    return JSONResponse({"detail": detail}, status_code=422)


@app.exception_handler(ai_provider.ProviderError)
async def provider_failure(request: Request, exc: ai_provider.ProviderError):
    logger.warning("AI service unavailable (%s)", exc.code)
    return JSONResponse(
        {
            "code": exc.code,
            "detail": "AI service unavailable. Check the configured providers or retry later.",
        },
        status_code=503,
    )


@app.exception_handler(SQLAlchemyError)
async def database_failure(request: Request, exc: SQLAlchemyError):
    logger.error("Database operation failed (%s)", type(exc).__name__)
    return JSONResponse({"detail": "Database operation failed"}, status_code=503)


@app.get("/")
def home():
    return {"message": "Multi-Agent AI Workspace Running"}


@app.get("/health")
def health_check():
    with engine.connect() as connection:
        connection.execute(text("SELECT 1"))
    return {"status": "healthy"}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8000, access_log=False)
