from pydantic import BaseModel
from schemas.chat_schema import MessageText


class AssistantRequest(BaseModel):
    question: MessageText
