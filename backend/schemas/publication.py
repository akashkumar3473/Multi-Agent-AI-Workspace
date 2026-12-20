"""Strict wire format for the Studio browser preview, never a source archive."""

import re
from datetime import datetime
from typing import Annotated, Self

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, model_validator

from schemas.studio import MAX_FILES, safe_path, text_only

MAX_BUNDLE_BYTES = 2_000_000
_PRIVATE = {"backend", "server", "node_modules", "credentials", "secrets"}
# A precaution for accidental disclosure. Only the browser's reachable frontend
# should be supplied, and the owner must still review it before publishing.
_CREDENTIAL = re.compile(
    r"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----"
    r"|\b(?:github_pat_|gh[pousr]_|gsk_|sk-|AIza)[A-Za-z0-9_-]{16,}"
    r"|(?:AKIA|ASIA)[A-Z0-9]{16}"
    r"|\beyJ[A-Za-z0-9_-]{1,512}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{10,}"
    r"|://[^\s/:@]{1,128}:[^\s/@]{1,512}@"
    r"|(?i:bearer\s+[A-Za-z0-9_.-]{12,}"
    r"|(?:api[_-]?key|secret|password|token)['\"]?\s*[:=]\s*['\"\x60][^\s'\"\x60]{8,})"
)


def is_frontend_path(path: str) -> bool:
    return all(
        not part.startswith(".") and part.partition(".")[0] not in _PRIVATE
        for part in path.lower().split("/")
    )


def public_path(path: str) -> str:
    if not is_frontend_path(safe_path(path)):
        raise ValueError("Private files cannot be published")
    return public_text(path)


def public_text(value: str) -> str:
    if _CREDENTIAL.search(value):
        raise ValueError("Remove possible credentials from the frontend before publishing")
    return text_only(value)


ModulePath = Annotated[str, Field(max_length=256), AfterValidator(public_path)]
BrowserText = Annotated[str, Field(max_length=MAX_BUNDLE_BYTES), AfterValidator(public_text)]
ImportName = Annotated[str, Field(max_length=512), AfterValidator(public_text)]
ImportPair = Annotated[tuple[ImportName, ModulePath], Field(strict=False)]


class BrowserModule(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    path: ModulePath
    code: BrowserText
    imports: list[ImportPair] = Field(max_length=MAX_FILES)


class PreviewBundle(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    markup: BrowserText
    styles: list[BrowserText] = Field(max_length=MAX_FILES)
    modules: list[BrowserModule] = Field(max_length=MAX_FILES * 2)
    scripts: list[ModulePath] = Field(max_length=MAX_FILES)
    app: ModulePath | None = None
    tailwind: bool | None = None

    @model_validator(mode="after")
    def validate_bundle(self) -> Self:
        if len(self.model_dump_json(exclude_none=True).encode()) > MAX_BUNDLE_BYTES:
            raise ValueError("Compiled frontend exceeds 2 MB")
        paths = {module.path for module in self.modules}
        if len(paths) != len(self.modules):
            raise ValueError("Duplicate preview module")
        scripts = {path for path in paths if not path.lower().endswith(".css")}
        if not set(self.scripts) <= scripts or (self.app and self.app not in self.scripts):
            raise ValueError("Invalid preview entry point")
        links = {}
        for module in self.modules:
            if not module.path.lower().endswith((".js", ".jsx", ".ts", ".tsx", ".mjs", ".css")):
                raise ValueError("Unsupported preview file")
            if module.path not in scripts and (module.code or module.imports):
                raise ValueError("Stylesheets cannot contain modules")
            for request, target in module.imports:
                if target not in paths or not re.match(r"^(?:\.{1,2}/|/(?!/))", request):
                    raise ValueError("Preview imports must refer to local frontend modules")
            links[module.path] = [target for _, target in module.imports]
        # CSS can also be linked directly by the HTML entry. Every JS module
        # must be reachable from an entry script, even with circular imports.
        pending = self.scripts.copy()
        visited = set()
        while pending:
            path = pending.pop()
            if path not in visited:
                visited.add(path)
                pending.extend(links[path])
        if scripts - visited:
            raise ValueError("Remove unused modules from the public preview")
        return self


class PublishRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    revision: int = Field(ge=0, lt=2**31)
    source_id: int | None = Field(ge=1, lt=2**31)
    bundle: PreviewBundle


class PublicationStatus(BaseModel):
    slug: str | None = None
    revision: int | None = None
    source_id: int | None = None
    published_at: datetime | None = None
