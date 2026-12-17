"""One rolling UTC day of AI request counts per account."""

from database.database import Base
from sqlalchemy import BigInteger, Column, Date, ForeignKey, Integer


class AIUsage(Base):
    __tablename__ = "ai_usage"

    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    day = Column(Date, nullable=False)
    used = Column(BigInteger, nullable=False)
