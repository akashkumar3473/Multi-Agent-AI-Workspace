"""Explicit selections for Studio's free project assistant."""

import re
from typing import Annotated, Literal

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)
from pydantic_core import PydanticCustomError

from schemas.studio import (
    EditableFile,
    PathName,
    conflicts,
    contains_credentials,
    is_frontend_path,
    text_only,
)

_EXTENSIONS = (".html", ".htm", ".js", ".jsx", ".ts", ".tsx", ".mjs", ".css", ".md", ".json")
_PRIVATE = re.compile(
    r"(^|/)(?:secret(?:\.[^/]*)?|id_(?:rsa|ed25519|dsa|ecdsa)[^/]*|[^/]*service[-_]?account[^/]*\.json"
    r"|package-lock\.json|npm-shrinkwrap\.json|[^/]*\.lock\.json)(?:/|$)"
)


def public_text(value: str) -> str:
    if contains_credentials(value):
        raise PydanticCustomError("credential", "Remove possible credentials first")
    return text_only(value)


class ProjectFile(EditableFile):
    @field_validator("path")
    @classmethod
    def frontend_only(cls, value: str) -> str:
        name = value.lower()
        if not is_frontend_path(name) or not name.endswith(_EXTENSIONS) or _PRIVATE.search(name):
            raise ValueError("Select a frontend source or documentation file")
        return value

    @field_validator("path", "content")
    @classmethod
    def no_credentials(cls, value: str) -> str:
        return public_text(value)


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


Prompt = Annotated[str, StringConstraints(strip_whitespace=True), AfterValidator(public_text)]
RequiredText = Annotated[Prompt, Field(min_length=1)]


class ChatTurn(StrictModel):
    role: Literal["user", "assistant"]
    content: RequiredText = Field(max_length=2000)


class IntelligenceRequest(StrictModel):
    action: Literal["chat", "review", "edit", "fix", "tests"]
    files: list[ProjectFile] = Field(min_length=1, max_length=12)
    active: PathName | None = None
    instruction: Prompt = Field(default="", max_length=4000)
    diagnostic: Prompt = Field(default="", max_length=1000)
    history: list[ChatTurn] = Field(default_factory=list, max_length=6)
    validation_error: Literal[
        "unchanged", "syntax", "imports", "runtime", "incomplete", "format", "tests"
    ] | None = None

    @model_validator(mode="after")
    def check_context(self):
        if self.action in {"chat", "edit"} and not self.instruction:
            raise ValueError("Enter a question or edit request")
        if self.action == "fix" and not (self.instruction or self.diagnostic):
            raise ValueError("Describe the problem or select an error")
        if self.history and self.action != "chat":
            raise ValueError("History is for chat only")
        if sum(len(file.content) for file in self.files) > 60_000:
            raise ValueError("Reduce the selection to 60,000 characters")
        paths = []
        for file in self.files:
            if any(conflicts(file.path, path) for path in paths):
                raise ValueError("File and folder names must be unique")
            paths.append(file.path)
        if self.active is not None and self.active not in paths:
            raise ValueError("Select the active file before sending it")
        return self


class BrowserStep(StrictModel):
    action: Literal["click", "exists", "text"]
    selector: RequiredText = Field(max_length=160)
    text: RequiredText | None = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def check_text(self):
        if (self.action == "text") != (self.text is not None):
            raise ValueError("Only text assertions require text")
        return self


class Finding(StrictModel):
    path: PathName
    line: int = Field(ge=1, le=40_001)
    severity: Literal["high", "medium", "low"]
    message: RequiredText = Field(max_length=1500)


class IntelligenceReply(StrictModel):
    message: RequiredText = Field(max_length=12_000)
    changes: list[ProjectFile] = Field(default_factory=list, max_length=6)
    tests: list[BrowserStep] = Field(default_factory=list, max_length=12)
    findings: list[Finding] = Field(default_factory=list, max_length=12)
