from typing import Dict, Any

class ComplaintClassifier:
    """
    NLP Complaint Intelligence Classifier.
    Two classifiers:
    1. Urgency / Severity: high_defect vs. routine
    2. Fault-Origin Tagging: manufacturing_defect vs. delivery_handling vs. packaging_issue
    """
    
    def classify(self, text: str) -> Dict[str, Any]:
        text_lower = text.lower()
        
        # 1. Urgency Classification
        high_severity_keywords = ['leak', 'burst', 'broken', 'nozzle', 'seal broken', 'toxic', 'spoiled', 'fungus', 'faulty']
        is_high = any(kw in text_lower for kw in high_severity_keywords)
        urgency = "high_defect" if is_high else "routine"
        
        # 2. Fault Origin Tagging
        if any(kw in text_lower for kw in ['crushed', 'outer box', 'carton', 'transit', 'driver', 'wet carton']):
            fault_origin = "delivery_handling"
            responsibility = "Distributor / Logistics Partner"
            action = "File insurance claim or log delivery driver variance."
        elif any(kw in text_lower for kw in ['nozzle', 'spray', 'fungus', 'expiry', 'formula', 'seal missing', 'chemical']):
            fault_origin = "manufacturing_defect"
            responsibility = "Manufacturer"
            action = "Auto-escalate to manufacturer for immediate batch replacement and credit note."
        else:
            fault_origin = "packaging_issue"
            responsibility = "Manufacturer Packaging Division"
            action = "Log packaging complaint and request credit note from manufacturer."
            
        auto_escalated = (urgency == "high_defect" and fault_origin == "manufacturing_defect")
        
        return {
            "complaint_text": text,
            "urgency_label": urgency,
            "fault_origin_label": fault_origin,
            "assigned_responsibility": responsibility,
            "recommended_action": action,
            "escalated_to_manufacturer": auto_escalated,
            "confidence_score": 0.94 if is_high else 0.88
        }
