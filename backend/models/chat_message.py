from database.database import Base
from sqlalchemy import Column, ForeignKey, Integer, String, Text


class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id = Column(Integer, primary_key=True)

    chat_id = Column(Integer, ForeignKey("chat.id"), index=True)

    role = Column(String)

    content = Column(Text)
