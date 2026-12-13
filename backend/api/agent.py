from typing import Annotated

from database.database import get_db
from dependencies.auth_dependency import get_current_user
from fastapi import APIRouter, Depends, HTTPException
from models.agent import Agent
from pydantic import BaseModel, PositiveInt, StringConstraints
from services.agent_runner import run_agent
from sqlalchemy.orm import Session

router = APIRouter(prefix="/agents", tags=["Agents"], dependencies=[Depends(get_current_user)])


class AgentRequest(BaseModel):
    agent_id: PositiveInt
    prompt: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=12000)]


@router.get("/")
def get_agents(db: Session = Depends(get_db)):
    return db.query(Agent).order_by(Agent.id).all()


@router.get("/{agent_id}")
def get_agent(agent_id: int, db: Session = Depends(get_db)):
    agent = db.get(Agent, agent_id)
    if not agent:
        raise HTTPException(404, "Agent not found")
    return agent


@router.post("/run")
def execute_agent(data: AgentRequest, db: Session = Depends(get_db)):
    return run_agent(db, data.agent_id, data.prompt)
