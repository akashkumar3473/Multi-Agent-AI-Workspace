from fastapi import HTTPException
from models.agent import Agent
from services import ai_provider
from sqlalchemy.orm import Session


def run_agent(db: Session, agent_id: int, prompt: str) -> dict[str, str]:
    agent = db.get(Agent, agent_id)
    if agent is None:
        raise HTTPException(404, "Agent not found")
    name, system = agent.name, agent.system_prompt
    db.close()
    return {"agent": name, "response": ai_provider.ask_ai(prompt, system=system)}
