from typing import Annotated

from pydantic import BaseModel, Field, StringConstraints


class AgentOutputCreate(BaseModel):
    project_id: int = Field(gt=0, le=2**31 - 1)
    agent_name: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)
    ]
    output: str = Field(min_length=1, max_length=200_000)
