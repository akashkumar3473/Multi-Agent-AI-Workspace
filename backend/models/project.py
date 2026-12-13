from database.database import Base
from sqlalchemy import Column, ForeignKey, Integer, String


class Project(Base):
    __tablename__ = "projects"

    id = Column(Integer, primary_key=True, index=True)

    title = Column(String, nullable=False)

    description = Column(String)

    status = Column(String, default="pending")
    workflow_step = Column(String, default="Pending")

    user_id = Column(Integer, ForeignKey("users.id"), index=True)
