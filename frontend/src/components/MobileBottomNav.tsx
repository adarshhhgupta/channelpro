import React from 'react';
import { useDistributor } from '../context/DistributorContext';
import { LayoutDashboard, ShoppingBag, Truck, BookOpen, Menu } from 'lucide-react';

interface Props {
  currentView: string;
  onNavigate: (view: string) => void;
  onToggleMenu: () => void;
}

export const MobileBottomNav: React.FC<Props> = ({ currentView, onNavigate, onToggleMenu }) => {
  const { orders, products } = useDistributor();

  const clearedCount = orders.filter(o => o.status === 'cleared').length;
  const reorderCount = products.filter(p => p.onHand <= p.reorder).length;

  return (
    <div className="fixed bottom-0 left-0 right-0 h-14 bg-[#1C2624] text-[#D8DED9] border-t border-[rgba(28,38,36,0.2)] flex items-center justify-around z-40 md:hidden select-none">
      {/* Dashboard Tab */}
      <button
        onClick={() => onNavigate('dashboard')}
        className={`flex flex-col items-center justify-center flex-1 h-full py-1 text-[10px] mono ${
          currentView === 'dashboard' ? 'text-white font-bold' : 'text-[#AEB8B4]'
        }`}
      >
        <LayoutDashboard size={18} className={currentView === 'dashboard' ? 'text-[#C9A15C]' : ''} />
        <span>Dash</span>
      </button>

      {/* Orders Tab */}
      <button
        onClick={() => onNavigate('orders')}
        className={`flex flex-col items-center justify-center flex-1 h-full py-1 text-[10px] mono relative ${
          currentView === 'orders' ? 'text-white font-bold' : 'text-[#AEB8B4]'
        }`}
      >
        <ShoppingBag size={18} className={currentView === 'orders' ? 'text-[#C9A15C]' : ''} />
        <span>Orders</span>
        {orders.length > 0 && (
          <span className="absolute top-1 right-3 mono text-[9px] px-1 bg-[#C9A15C] text-black font-bold rounded-full">
            {orders.length}
          </span>
        )}
      </button>

      {/* Deliveries Tab */}
      <button
        onClick={() => onNavigate('deliveries')}
        className={`flex flex-col items-center justify-center flex-1 h-full py-1 text-[10px] mono relative ${
          currentView === 'deliveries' ? 'text-white font-bold' : 'text-[#AEB8B4]'
        }`}
      >
        <Truck size={18} className={currentView === 'deliveries' ? 'text-[#C9A15C]' : ''} />
        <span>Deliveries</span>
        {clearedCount > 0 && (
          <span className="absolute top-1 right-3 mono text-[9px] px-1 bg-emerald-500 text-white font-bold rounded-full">
            {clearedCount}
          </span>
        )}
      </button>

      {/* Stock Ledger Tab */}
      <button
        onClick={() => onNavigate('stock_ledger')}
        className={`flex flex-col items-center justify-center flex-1 h-full py-1 text-[10px] mono relative ${
          currentView === 'stock_ledger' ? 'text-white font-bold' : 'text-[#AEB8B4]'
        }`}
      >
        <BookOpen size={18} className={currentView === 'stock_ledger' ? 'text-[#C9A15C]' : ''} />
        <span>Stock</span>
        {reorderCount > 0 && (
          <span className="absolute top-1 right-3 mono text-[9px] px-1 bg-rose-500 text-white font-bold rounded-full">
            {reorderCount}
          </span>
        )}
      </button>

      {/* Menu Drawer Toggle */}
      <button
        onClick={onToggleMenu}
        className="flex flex-col items-center justify-center flex-1 h-full py-1 text-[10px] mono text-[#AEB8B4] hover:text-white"
      >
        <Menu size={18} />
        <span>Menu</span>
      </button>
    </div>
  );
};
