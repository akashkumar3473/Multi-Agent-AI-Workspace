import re
from datetime import datetime, timezone
from typing import Annotated, Literal

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
)

MAX_FILES = 100
MAX_FILE_CHARS = 200_000
MAX_TOTAL_CHARS = 1_000_000

# ZIP names must be relative and unambiguous after extraction on Windows too.
_DEVICE = re.compile(r"(?i)(?:con|prn|aux|nul|com[0-9]|lpt[0-9])")

# Shared safeguards for sending preview data to an AI provider or a published site.
_PRIVATE = {"backend", "server", "node_modules", "credentials", "secrets"}
_CREDENTIAL = re.compile(
    r"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----"
    r"|\b(?:github_pat_|gh[pousr]_|gsk_|sk-|AIza)[A-Za-z0-9_-]{16,}"
    r"|(?:AKIA|ASIA)[A-Z0-9]{16}"
    r"|\beyJ[A-Za-z0-9_-]{1,512}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{10,}"
    r"|://[^\s/:@]{1,128}:[^\s/@]{1,512}@"
    r"|(?i:bearer\s+[A-Za-z0-9_.-]{12,}"
    r"|[?&](?:api[_-]?key|access[_-]?token|password|token)=[^&\s'\"]{8,}"
    r"|(?:api[_-]?key|secret|password|token)['\"]?\s*[:=]\s*['\"\x60][^\s'\"\x60]{8,})"
)


def contains_credentials(value: str) -> bool:
    return _CREDENTIAL.search(value) is not None


def is_frontend_path(path: str) -> bool:
    return all(
        not part.startswith(".") and part.partition(".")[0] not in _PRIVATE
        for part in path.lower().split("/")
    )


def safe_path(path: str) -> str:
    if not re.fullmatch(r"[A-Za-z0-9._@()+ /-]+", path):
        raise ValueError("Use a relative project path with forward slashes")
    for part in path.split("/"):
        if (
            not part
            or part.strip() != part
            or part.endswith(".")
            or part.lower() == ".git"
            or _DEVICE.fullmatch(part.partition(".")[0].rstrip())
        ):
            raise ValueError("Invalid or reserved file name")
    return path


def text_only(value: str) -> str:
    if "\0" in value:
        raise ValueError("Only text files are supported")
    return value


PathName = Annotated[str, Field(max_length=240), AfterValidator(safe_path)]
SourceText = Annotated[str, Field(max_length=MAX_FILE_CHARS), AfterValidator(text_only)]


class SourceFile(BaseModel):
    model_config = ConfigDict(extra="forbid")
    path: PathName
    content: SourceText


def conflicts(path: str, other: str) -> bool:
    left, right = path.lower(), other.lower()
    return left == right or left.startswith(right + "/") or right.startswith(left + "/")


class SaveSnapshot(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    revision: int = Field(ge=0, lt=2**31 - 1)
    source_id: int | None = Field(ge=1, lt=2**31)
    files: list[SourceFile] = Field(max_length=MAX_FILES)

    @field_validator("files")
    @classmethod
    def validate_tree(cls, files: list[SourceFile]) -> list[SourceFile]:
        if sum(len(file.content) for file in files) > MAX_TOTAL_CHARS:
            raise ValueError("Project is too large")
        seen = []
        for file in files:
            if any(conflicts(file.path, path) for path in seen):
                raise ValueError("File and folder names must be unique")
            seen.append(file.path)
        return files


class Snapshot(SaveSnapshot):
    title: str
    latest_id: int | None


class VersionInfo(BaseModel):
    revision: int
    created_at: datetime | None
    file_count: int
    source_id: int | None

    @field_validator("created_at")
    @classmethod
    def as_utc(cls, value: datetime | None):
        # SQLite returns naive timestamps even when written with a UTC offset.
        if value is None:
            return None
        return value.astimezone(timezone.utc) if value.tzinfo else value.replace(tzinfo=timezone.utc)


class EditableFile(BaseModel):
    model_config = ConfigDict(extra="forbid")
    path: PathName
    content: Annotated[str, Field(max_length=40_000), AfterValidator(text_only)]


class EditRequest(EditableFile):
    instruction: Annotated[
        str,
        StringConstraints(strip_whitespace=True, min_length=1, max_length=4_000),
        AfterValidator(text_only),
    ]


class FixRequest(EditableFile):
    diagnostic: Annotated[
        str,
        StringConstraints(strip_whitespace=True, min_length=1, max_length=1_000),
        AfterValidator(text_only),
    ]
    validation_error: Literal[
        "unchanged", "format", "syntax", "imports", "runtime", "incomplete"
    ] | None = None

    @field_validator("path")
    @classmethod
    def preview_source(cls, path: str) -> str:
        extensions = (".htm", ".html", ".css", ".js", ".jsx", ".ts", ".tsx", ".mjs")
        if not is_frontend_path(path) or not path.lower().endswith(extensions):
            raise ValueError("AI fixes require a preview source file")
        return path

    @field_validator("path", "content", "diagnostic")
    @classmethod
    def check_for_credentials(cls, value: str) -> str:
        if contains_credentials(value):
            raise ValueError("Remove possible credentials before requesting an AI fix")
        return value
