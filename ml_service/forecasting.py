import math
import random
from typing import Dict, List, Any

class DemandForecaster:
    """
    Per-retailer, per-SKU time-series demand forecasting model.
    Combines seasonal trends, exponential smoothing, and festival boost multipliers.
    Output feeds Reorder Point (ROP) safety stock & manufacturer negotiation leverage.
    """
    
    def predict_demand(self, sku: str, retailer_id: str, historical_sales: List[int] = None) -> Dict[str, Any]:
        if not historical_sales:
            # Generate realistic synthetic baseline historical sales (30 days)
            base = 15 if "SOAP" in sku or "ORS" in sku else 8
            historical_sales = [max(2, int(base + math.sin(i / 3.0) * 4 + random.normalvariate(0, 1.5))) for i in range(30)]
            
        # Exponential smoothing (alpha = 0.3)
        alpha = 0.3
        smoothed = historical_sales[0]
        for val in historical_sales[1:]:
            smoothed = alpha * val + (1 - alpha) * smoothed
            
        avg_daily = max(1.0, round(smoothed, 2))
        
        # Festival / seasonal multiplier (e.g. Diwali / summer demand)
        seasonality_factor = 1.25 if "HIT" in sku or "SOAP" in sku else 1.10
        projected_30d_demand = int(avg_daily * 30 * seasonality_factor)
        
        # Lead time (days) & Safety stock calculation
        lead_time_days = 5
        safety_stock = int(avg_daily * 3.5)
        recommended_rop = int((avg_daily * lead_time_days) + safety_stock)
        
        # Negotiation leverage insight for distributor
        negotiation_leverage = (
            f"Demand for {sku} projected to rise by {int((seasonality_factor - 1)*100)}% next month. "
            f"Use aggregated 30-day demand forecast ({projected_30d_demand} units) to lock in "
            f"a 4% bulk volume discount with manufacturer."
        )
        
        return {
            "sku": sku,
            "retailer_id": retailer_id,
            "avg_daily_usage": avg_daily,
            "projected_30d_demand": projected_30d_demand,
            "recommended_rop": recommended_rop,
            "safety_stock": safety_stock,
            "seasonality_factor": seasonality_factor,
            "historical_trend": historical_sales[-14:],
            "negotiation_leverage": negotiation_leverage
        }
