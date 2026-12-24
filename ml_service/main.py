import hmac
import os

from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field
from typing import Optional
from rag_assistant import GroundedRagAssistant
from text_to_sql import TextToSql

app = FastAPI(
    title="ChannelPro ML Microservice",
    description="Answers questions with a language model: grounded assistant and text-to-SQL",
    version="1.0.0"
)

def require_backend(x_service_key: str = Header(default="")):
    """Only our own backend may use this service: it spends money on a language model. With no
    ASSISTANT_KEY configured it refuses everybody, so forgetting the setting cannot leave it open."""
    want = os.environ.get("ASSISTANT_KEY", "").strip()
    if not want or not hmac.compare_digest(x_service_key.encode(), want.encode()):
        raise HTTPException(status_code=401, detail="Not allowed")


locked = [Depends(require_backend)]

rag_assistant = GroundedRagAssistant()
text_to_sql = TextToSql()

class RagRequest(BaseModel):
    question: str
    role: Optional[str] = "distributor"
    mcp_token: Optional[str] = None  # short-lived per-user token minted by the backend; enables live-data tools

class TextToSqlRequest(BaseModel):
    question: str
    schema_doc: str = Field(alias="schema")

@app.get("/health")
def health_check():
    return {"status": "healthy", "service": "ChannelPro ML Microservice", "version": "1.0.0"}

@app.post("/assistant/ask", dependencies=locked)
def ask_assistant(req: RagRequest):
    return rag_assistant.answer_question(req.question, req.role, req.mcp_token)

@app.post("/text_to_sql", dependencies=locked)
def generate_sql(req: TextToSqlRequest):
    # Generation only. The backend validates and executes under a restricted, tenant-scoped DB role.
    try:
        return {"sql": text_to_sql.generate(req.question, req.schema_doc)}
    except Exception:
        raise HTTPException(status_code=503, detail="SQL generator unavailable")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
