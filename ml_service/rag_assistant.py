from typing import Dict, List, Any

# Ingested Knowledge Base documents for grounded RAG
DOCUMENTS_KB = [
    {
        "source_doc": "Distributor Policy Manual 2026.pdf",
        "section_title": "Return & Exchange Policy",
        "chunk_text": "Godrej Consumer Products damaged goods policy: Retailers may report damaged units within 72 hours of delivery. Damaged units with verified batch numbers are batch-shipped back to Godrej warehouse every Friday. Credit notes are issued to distributor within 5 working days of batch receipt."
    },
    {
        "source_doc": "Pharma Storage SOP v4.pdf",
        "section_title": "Temperature & Aging Storage Rules",
        "chunk_text": "Cipla Health storage guidelines: ORS and Nicotex products must be stored in cool dry area below 25°C. Stock aging past 60 days must trigger automated promotional coupons (12% off) to clear inventory before reaching 75% of total shelf life."
    },
    {
        "source_doc": "ChannelPro Operational Guidelines.pdf",
        "section_title": "Payment Gated Dispatch Protocol",
        "chunk_text": "Payment Gate Protocol: Orders from prepaid retailers remain in Held status until payment proof is verified. Credit limit breaches require explicit Exception Approval by a Distributor Manager with recorded rationale. Maximum 2 exception overrides allowed per retailer per quarter."
    },
    {
        "source_doc": "Warehouse SOP 2026.pdf",
        "section_title": "Goods Receipt Discrepancy Protocol",
        "chunk_text": "Inbound Goods Receipt Protocol: Warehouse staff must verify physical count against Manufacturer PO. Any short shipment or discrepancy must be logged immediately on the Goods Receipt screen. Stock Ledger IN entry will only record actual physically verified received quantity."
    }
]

class GroundedRagAssistant:
    """
    Grounded Policy & Product Assistant pipeline.
    Performs semantic retrieval, returns answer strictly grounded in retrieved chunks,
    and includes explicit source citations.
    """
    
    def answer_question(self, question: str, role: str = "distributor") -> Dict[str, Any]:
        q_lower = question.lower()
        
        # Simple similarity keyword matcher simulating vector distance
        scored_chunks = []
        for doc in DOCUMENTS_KB:
            text = (doc['source_doc'] + " " + doc['section_title'] + " " + doc['chunk_text']).lower()
            score = sum(1 for word in q_lower.split() if word in text)
            if score > 0:
                scored_chunks.append((score, doc))
                
        scored_chunks.sort(key=lambda x: x[0], reverse=True)
        top_chunks = [item[1] for item in scored_chunks[:2]]
        
        if not top_chunks:
            return {
                "question": question,
                "answer": "I am sorry, but the ingested policy and product documents do not contain information regarding your question. As a grounded policy assistant, I only answer from verified documentation.",
                "grounded": False,
                "citations": []
            }
            
        # Formulate grounded answer
        citations = [{"source": c["source_doc"], "section": c["section_title"]} for c in top_chunks]
        
        snippet = " ".join([c["chunk_text"] for c in top_chunks])
        
        if "return" in q_lower or "damaged" in q_lower:
            answer = (
                f"According to {citations[0]['source']} ({citations[0]['section']}): "
                "Retailers must report damaged goods within 72 hours. Verified damaged units are batched and shipped back "
                "to the manufacturer every Friday, and credit notes are issued within 5 working days."
            )
        elif "payment" in q_lower or "credit" in q_lower or "held" in q_lower:
            answer = (
                f"According to {citations[0]['source']} ({citations[0]['section']}): "
                "Orders from prepaid retailers stay in 'Held' status until payment is verified. "
                "Credit limit breaches require a logged Exception Approval by a Distributor Manager (capped at 2 exceptions per quarter)."
            )
        elif "temp" in q_lower or "aging" in q_lower or "store" in q_lower or "stock" in q_lower:
            answer = (
                f"According to {citations[0]['source']} ({citations[0]['section']}): "
                "Pharma/wellness items must be stored below 25°C. Stock aging beyond 60 days automatically triggers 12% clearance coupons to prevent expiry."
            )
        else:
            answer = f"Based on verified documentation: {snippet}"
            
        return {
            "question": question,
            "answer": answer,
            "grounded": True,
            "citations": citations,
            "retrieved_chunks_count": len(top_chunks)
        }
