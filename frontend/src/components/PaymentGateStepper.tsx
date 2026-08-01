import React from 'react';

interface Props {
  status: 'placed' | 'payment_check' | 'held' | 'approved' | 'dispatched' | 'delivered';
  paymentMode?: string;
  holdReason?: string;
}

export const PaymentGateStepper: React.FC<Props> = ({ status, paymentMode, holdReason }) => {
  // Determine state of node 1 (Placed), node 2 (Payment Check), node 3 (Approved)
  let n1: 'done' | 'current' | 'blocked' | 'default' = 'done';
  let n2: 'done' | 'current' | 'blocked' | 'default' = 'default';
  let n3: 'done' | 'current' | 'blocked' | 'default' = 'default';

  if (status === 'placed') {
    n2 = 'current';
  } else if (status === 'payment_check' || status === 'held') {
    n2 = holdReason?.includes('Credit Limit') ? 'blocked' : 'current';
  } else if (status === 'approved' || status === 'dispatched' || status === 'delivered') {
    n2 = 'done';
    n3 = 'done';
  }

  return (
    <div className="stepper-container" title={holdReason || `Status: ${status}`}>
      {/* Node 1: Placed */}
      <div className="stepper-node">
        <div className={`stepper-dot ${n1}`}>✓</div>
        <span className="font-medium text-slate-700">Placed</span>
      </div>

      <div className="stepper-line" />

      {/* Node 2: Payment Check */}
      <div className="stepper-node">
        <div className={`stepper-dot ${n2}`}>
          {n2 === 'done' ? '✓' : n2 === 'blocked' ? '!' : '2'}
        </div>
        <span className={n2 === 'current' ? 'font-semibold text-amber-700' : n2 === 'blocked' ? 'font-semibold text-red-600' : 'text-slate-500'}>
          {n2 === 'blocked' ? 'Held (Limit)' : n2 === 'current' ? 'Payment Check' : 'Payment OK'}
        </span>
      </div>

      <div className="stepper-line" />

      {/* Node 3: Approved */}
      <div className="stepper-node">
        <div className={`stepper-dot ${n3}`}>
          {n3 === 'done' ? '✓' : '3'}
        </div>
        <span className={n3 === 'done' ? 'font-semibold text-emerald-700' : 'text-slate-500'}>Approved</span>
      </div>
    </div>
  );
};
