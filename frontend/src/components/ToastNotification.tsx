import React from 'react';
import { useDistributor } from '../context/DistributorContext';

export const ToastNotification: React.FC = () => {
  const { toastMessage } = useDistributor();

  if (!toastMessage) return null;

  return (
    <div key={toastMessage} role="status" className="toast bg-[var(--ink)] text-[var(--paper)]">
      {toastMessage}
    </div>
  );
};
