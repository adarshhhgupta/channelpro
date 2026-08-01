import React, { useState } from 'react';
import { ShoppingBag, Tag, CheckCircle } from 'lucide-react';

interface Props {
  onOrderPlaced: () => void;
}

export const RetailerCatalogView: React.FC<Props> = ({ onOrderPlaced }) => {
  const [cart, setCart] = useState<Record<string, number>>({});
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [orderSuccess, setOrderSuccess] = useState(false);

  const products = [
    { sku: 'GC-SOAP-75G', name: 'Cinthol Original Soap 75g (Pack of 4)', category: 'Personal Care', price: 140, stock: 180, coupon: null },
    { sku: 'GC-HIT-400ML', name: 'Godrej Kala HIT Mosquito Spray 400ml', category: 'Household', price: 230, stock: 45, coupon: { code: 'HIT-CLEAR-12', discount: 12, text: '12% Aging Stock Clearance Discount' } },
    { sku: 'CH-ORSL-200ML', name: 'Cipla ORS Apple Flavor 200ml Liquid', category: 'Pharma Wellness', price: 35, stock: 320, coupon: null },
    { sku: 'CH-NICO-4MG', name: 'Nicotex Mint Chewing Gum 4mg (9s)', category: 'Pharma Wellness', price: 110, stock: 25, coupon: null },
    { sku: 'DB-HONEY-500G', name: 'Dabur 100% Pure Honey 500g Bottle', category: 'FMCG Foods', price: 245, stock: 95, coupon: null },
  ];

  const updateQty = (sku: string, delta: number) => {
    setCart(prev => {
      const current = prev[sku] || 0;
      const next = Math.max(0, current + delta);
      if (next === 0) {
        const { [sku]: _, ...rest } = prev;
        return rest;
      }
      return { ...prev, [sku]: next };
    });
  };

  const totalCartItems = Object.values(cart).reduce((a, b) => a + b, 0);

  const cartDetails = Object.entries(cart).map(([sku, qty]) => {
    const prod = products.find(p => p.sku === sku)!;
    const unitPrice = prod.coupon ? prod.price * (1 - prod.coupon.discount / 100) : prod.price;
    return {
      prod,
      qty,
      unitPrice,
      subtotal: unitPrice * qty
    };
  });

  const cartTotal = cartDetails.reduce((sum, item) => sum + item.subtotal, 0);

  const handlePlaceOrder = () => {
    setOrderSuccess(true);
    setCart({});
    setIsCartOpen(false);
    setTimeout(() => {
      setOrderSuccess(false);
      onOrderPlaced();
    }, 2000);
  };

  return (
    <div className="space-y-6">
      {orderSuccess && (
        <div className="p-4 bg-[var(--green-soft)] border border-emerald-200 text-[var(--green)] rounded-sm mono text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle size={18} />
            <span>Order placed successfully! Evaluated by Payment-Gate state machine.</span>
          </div>
          <span>Redirecting to My Orders...</span>
        </div>
      )}

      {/* Catalog Grid Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="display font-semibold text-lg">Distributor Product Catalog</h2>
          <p className="mono text-xs text-slate-500">Retailer Account: Sri Krishna Stores (Credit Limit Terms)</p>
        </div>
        <button
          onClick={() => setIsCartOpen(true)}
          className="px-4 py-2 bg-[var(--ink)] text-white rounded-sm text-xs mono font-medium flex items-center gap-2 relative"
        >
          <ShoppingBag size={16} />
          <span>VIEW_CART ({totalCartItems})</span>
          {totalCartItems > 0 && (
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping absolute -top-1 -right-1" />
          )}
        </button>
      </div>

      {/* Product Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {products.map(p => (
          <div key={p.sku} className="panel-card p-5 space-y-4 flex flex-col justify-between hover:shadow-md transition-shadow">
            <div>
              <div className="flex items-start justify-between gap-2">
                <span className="mono text-[11px] text-slate-400">{p.sku}</span>
                <span className="badge slate text-[10px]">{p.category}</span>
              </div>
              <h3 className="font-semibold text-sm text-slate-900 mt-1">{p.name}</h3>

              {p.coupon && (
                <div className="mt-2.5 p-2 bg-[var(--amber-soft)] border border-amber-200 rounded-sm text-[11px] text-amber-900 flex items-center gap-1.5 mono">
                  <Tag size={13} className="text-amber-700 shrink-0" />
                  <span>{p.coupon.text}</span>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-[var(--line)] flex items-center justify-between">
              <div>
                <div className="mono text-[10px] text-slate-400 uppercase">Unit Price</div>
                <div className="mono font-bold text-base text-slate-900">
                  {p.coupon ? (
                    <span>
                      <span className="line-through text-slate-400 text-xs mr-1">₹{p.price}</span>
                      ₹{Math.round(p.price * (1 - p.coupon.discount / 100))}
                    </span>
                  ) : (
                    `₹${p.price}`
                  )}
                </div>
              </div>

              {/* Quantity Controls */}
              <div className="flex items-center border border-slate-300 rounded-sm bg-white overflow-hidden">
                <button
                  onClick={() => updateQty(p.sku, -1)}
                  className="px-2.5 py-1 text-slate-600 hover:bg-slate-100 mono font-bold text-xs"
                >
                  -
                </button>
                <span className="px-3 mono font-semibold text-xs text-slate-800">
                  {cart[p.sku] || 0}
                </span>
                <button
                  onClick={() => updateQty(p.sku, 1)}
                  className="px-2.5 py-1 text-slate-600 hover:bg-slate-100 mono font-bold text-xs"
                >
                  +
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Cart Modal / Drawer */}
      {isCartOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-4">
              <span className="display font-semibold text-base">Your Order Cart</span>
              <button onClick={() => setIsCartOpen(false)} className="mono text-xs text-slate-500 hover:underline">
                CLOSE
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[var(--line)]">
              {cartDetails.length === 0 ? (
                <div className="text-center text-xs text-slate-500 py-12 mono">
                  Your cart is empty. Add items from the catalog.
                </div>
              ) : (
                cartDetails.map(item => (
                  <div key={item.prod.sku} className="py-3 flex items-center justify-between">
                    <div>
                      <div className="font-semibold text-xs text-slate-800">{item.prod.name}</div>
                      <div className="mono text-[11px] text-slate-500">{item.qty} × ₹{item.unitPrice}</div>
                    </div>
                    <div className="mono font-bold text-sm text-slate-900">
                      ₹{item.subtotal.toLocaleString()}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Payment Terms Panel */}
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-sm space-y-2 text-xs">
              <div className="flex justify-between mono font-semibold text-slate-800">
                <span>Payment Terms Mode:</span>
                <span className="text-[var(--slate)]">CREDIT LIMIT</span>
              </div>
              <div className="flex justify-between mono text-[11px] text-slate-600">
                <span>Credit Limit: ₹50,000</span>
                <span>Outstanding: ₹12,400</span>
              </div>
            </div>

            <div className="pt-4 border-t border-[var(--line)] space-y-4">
              <div className="flex justify-between items-center">
                <span className="display font-semibold text-base">Total Due</span>
                <span className="mono font-bold text-xl text-slate-900">₹{cartTotal.toLocaleString()}</span>
              </div>
              <button
                disabled={cartTotal === 0}
                onClick={handlePlaceOrder}
                className="w-full py-3 bg-[var(--ink)] text-white rounded-sm text-xs mono font-semibold disabled:opacity-50 hover:opacity-90 transition-opacity"
              >
                PLACE_ORDER_GATED_DISPATCH →
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
