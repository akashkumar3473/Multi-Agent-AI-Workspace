from typing import Annotated

from pydantic import BaseModel, PositiveInt, StringConstraints

MessageText = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=12000, pattern=r"^[^\x00]+$"),
]


class ChatCreate(BaseModel):
    project_id: PositiveInt | None = None


class ChatMessageRequest(ChatCreate):
    message: MessageText
