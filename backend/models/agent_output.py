from database.database import Base
from sqlalchemy import Column, ForeignKey, Integer, String, Text


class AgentOutput(Base):
    __tablename__ = "agent_outputs"

    id = Column(Integer, primary_key=True, index=True)

    agent_name = Column(String)

    output = Column(Text)

    project_id = Column(Integer, ForeignKey("projects.id"), index=True)
