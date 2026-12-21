from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from typing import Optional, List
from forecasting import DemandForecaster
from nlp_classifier import ComplaintClassifier
from rag_assistant import GroundedRagAssistant
from text_to_sql import TextToSql

app = FastAPI(
    title="ChannelPro ML Microservice",
    description="Python FastAPI ML Microservice for Demand Forecasting, Complaint NLP, Anomaly Detection & RAG Assistant",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

forecaster = DemandForecaster()
classifier = ComplaintClassifier()
rag_assistant = GroundedRagAssistant()
text_to_sql = TextToSql()

class ForecastRequest(BaseModel):
    sku: str
    retailer_id: str
    historical_sales: Optional[List[int]] = None

class ComplaintRequest(BaseModel):
    text: str
    retailer_id: Optional[str] = None

class RagRequest(BaseModel):
    question: str
    role: Optional[str] = "distributor"
    mcp_token: Optional[str] = None  # short-lived per-user token minted by the backend; enables live-data tools

class TextToSqlRequest(BaseModel):
    question: str
    schema_doc: str = Field(alias="schema")

class AnomalyRequest(BaseModel):
    staff_id: str
    order_qty: int
    dispatched_qty: int

@app.get("/health")
def health_check():
    return {"status": "healthy", "service": "ChannelPro ML Microservice", "version": "1.0.0"}

@app.post("/forecast")
def get_forecast(req: ForecastRequest):
    return forecaster.predict_demand(req.sku, req.retailer_id, req.historical_sales)

@app.post("/classify_complaint")
def classify_complaint(req: ComplaintRequest):
    return classifier.classify(req.text)

@app.post("/assistant/ask")
def ask_assistant(req: RagRequest):
    return rag_assistant.answer_question(req.question, req.role, req.mcp_token)

@app.post("/text_to_sql")
def generate_sql(req: TextToSqlRequest):
    # Generation only. The backend validates and executes under a restricted, tenant-scoped DB role.
    try:
        return {"sql": text_to_sql.generate(req.question, req.schema_doc)}
    except Exception:
        raise HTTPException(status_code=503, detail="SQL generator unavailable")

@app.post("/detect_anomalies")
def detect_anomalies(req: AnomalyRequest):
    variance = abs(req.dispatched_qty - req.order_qty)
    threshold = int(req.order_qty * 0.15) # 15% variance threshold
    is_anomaly = variance > threshold
    return {
        "staff_id": req.staff_id,
        "order_qty": req.order_qty,
        "dispatched_qty": req.dispatched_qty,
        "variance": variance,
        "is_anomaly": is_anomaly,
        "risk_score": round(min(1.0, variance / max(1, req.order_qty)), 2),
        "flag_type": "Potential Pilferage or Packing Error" if is_anomaly else "Normal Execution"
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
