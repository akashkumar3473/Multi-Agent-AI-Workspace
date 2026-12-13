from database.database import Base
from sqlalchemy import Column, DateTime, ForeignKey, Integer, String
from sqlalchemy.sql import func


class Chat(Base):
    __tablename__ = "chat"

    id = Column(Integer, primary_key=True)

    user_id = Column(Integer, ForeignKey("users.id"), index=True)

    title = Column(String)

    agent_id = Column(Integer, ForeignKey("agents.id"), nullable=True)

    created_at = Column(DateTime, server_default=func.now())
