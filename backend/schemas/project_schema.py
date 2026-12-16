from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints


class ProjectCreate(BaseModel):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
    description: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=20_000)
    ]


class ProjectResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    description: str | None
    status: str | None
    workflow_step: str | None
    user_id: int
    checkpoint_steps: list[str] = Field(default_factory=list)
