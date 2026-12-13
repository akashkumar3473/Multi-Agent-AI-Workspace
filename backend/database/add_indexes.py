"""Optional, additive migration for existing installations. Run once after backup."""

from models.agent_output import AgentOutput
from models.chat import Chat
from models.chat_message import ChatMessage
from models.project import Project
from sqlalchemy import inspect

from database.database import engine


def add_indexes(bind):
    with bind.begin() as connection:
        inspector = inspect(connection)
        for model in (Project, Chat, ChatMessage, AgentOutput):
            table = model.__table__
            if inspector.has_table(table.name):
                for index in table.indexes:
                    index.create(connection, checkfirst=True)


if __name__ == "__main__":
    add_indexes(engine)
