import React from 'react';
import { useDistributor } from '../context/DistributorContext';

export const ToastNotification: React.FC = () => {
  const { toastMessage } = useDistributor();

  if (!toastMessage) return null;

  return (
    <div className="fixed bottom-6 right-6 bg-[var(--ink)] text-white px-4 py-3 rounded-sm text-xs mono shadow-xl z-[100] animate-bounce max-w-sm border border-slate-700">
      {toastMessage}
    </div>
  );
};
