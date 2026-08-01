import React, { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, History, Layers } from 'lucide-react';

export const StockLedgerView: React.FC = () => {
  const [selectedSku, setSelectedSku] = useState('GC-SOAP-75G');

  const products = [
    { sku: 'GC-SOAP-75G', name: 'Cinthol Original Soap 75g (Pack of 4)', stock: 180, rop: 120, status: 'sufficient' },
    { sku: 'GC-HIT-400ML', name: 'Godrej Kala HIT Mosquito Spray 400ml', stock: 45, rop: 80, status: 'below_rop' },
    { sku: 'CH-ORSL-200ML', name: 'Cipla ORS Apple Flavor 200ml Liquid', stock: 320, rop: 250, status: 'sufficient' },
    { sku: 'CH-NICO-4MG', name: 'Nicotex Mint Chewing Gum 4mg (9s)', stock: 25, rop: 40, status: 'below_rop' },
    { sku: 'DB-HONEY-500G', name: 'Dabur 100% Pure Honey 500g Bottle', stock: 95, rop: 60, status: 'sufficient' },
  ];

  // Stock movements database map
  const movementsMap: Record<string, any[]> = {
    'GC-SOAP-75G': [
      { id: 'sm_02', type: 'OUT', delta: -120, balance: 180, ref: 'Order PO-2214 · Sri Krishna Stores', date: '2026-07-31 14:20' },
      { id: 'sm_01', type: 'IN', delta: 300, balance: 300, ref: 'Goods Receipt gr_1001 · Godrej CP Inbound PO-901', date: '2026-07-17 10:15' },
    ],
    'GC-HIT-400ML': [
      { id: 'sm_04', type: 'OUT', delta: -55, balance: 45, ref: 'Order PO-2210 · Venkatesh Enterprises', date: '2026-06-22 16:45' },
      { id: 'sm_03', type: 'IN', delta: 100, balance: 100, ref: 'Goods Receipt gr_1002 · Godrej CP Inbound PO-902', date: '2026-05-28 09:30' },
    ],
    'CH-ORSL-200ML': [
      { id: 'sm_07', type: 'IN', delta: 200, balance: 320, ref: 'Goods Receipt gr_1003 · Cipla Health Inbound PO-903', date: '2026-07-22 11:00' },
      { id: 'sm_08', type: 'OUT', delta: -80, balance: 120, ref: 'Order PO-2205 · New Milan Traders', date: '2026-07-15 15:30' },
    ],
    'CH-NICO-4MG': [
      { id: 'sm_06', type: 'OUT', delta: -25, balance: 25, ref: 'Order PO-2212 · Raghav Agencies', date: '2026-07-28 17:10' },
      { id: 'sm_05', type: 'IN', delta: 50, balance: 50, ref: 'Goods Receipt gr_1004 · Cipla Health Inbound PO-904', date: '2026-07-12 11:20' },
    ],
    'DB-HONEY-500G': [
      { id: 'sm_09', type: 'IN', delta: 100, balance: 95, ref: 'Goods Receipt gr_1005 · Dabur India Inbound PO-905', date: '2026-07-27 13:40' },
    ]
  };

  const selectedProd = products.find(p => p.sku === selectedSku) || products[0];
  const selectedMovements = movementsMap[selectedSku] || [];

  const in30d = selectedMovements.filter(m => m.type === 'IN').reduce((sum, m) => sum + m.delta, 0);
  const out30d = Math.abs(selectedMovements.filter(m => m.type === 'OUT').reduce((sum, m) => sum + m.delta, 0));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left Column: Product Master List */}
      <div className="lg:col-span-5 panel-card overflow-hidden">
        <div className="panel-header">
          <span className="display font-semibold text-sm">Product Master Stock List</span>
          <span className="mono text-xs text-slate-500">Select to View Ledger</span>
        </div>
        <div className="divide-y divide-[var(--line)]">
          {products.map(p => (
            <div
              key={p.sku}
              onClick={() => setSelectedSku(p.sku)}
              className={`p-3.5 flex items-center justify-between cursor-pointer transition-colors ${
                selectedSku === p.sku ? 'bg-slate-100 border-l-4 border-l-[var(--slate)]' : 'hover:bg-slate-50'
              }`}
            >
              <div>
                <div className="mono font-semibold text-xs text-slate-900">{p.sku}</div>
                <div className="text-slate-600 text-xs font-medium truncate max-w-[200px]">{p.name}</div>
              </div>
              <div className="text-right">
                <span className={`badge ${p.status === 'sufficient' ? 'good' : 'bad'}`}>
                  {p.status === 'sufficient' ? 'sufficient' : 'insufficient · below reorder point'}
                </span>
                <div className="mono text-[11px] text-slate-500 mt-1">Stock: {p.stock} (ROP: {p.rop})</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Right Column: Stock Movement Ledger (Canonical Source of Truth) */}
      <div className="lg:col-span-7 panel-card overflow-hidden">
        <div className="panel-header">
          <div>
            <span className="display font-semibold text-sm">Stock Movement Ledger</span>
            <div className="mono text-xs text-[var(--slate)]">{selectedProd.sku} — {selectedProd.name}</div>
          </div>
          <span className="badge slate mono">SOURCE OF TRUTH</span>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-3 divide-x divide-[var(--line)] border-b border-[var(--line)] bg-[#FCFCFA] p-3 text-center">
          <div>
            <div className="mono text-[10px] uppercase text-slate-500">Current Balance</div>
            <div className="mono font-bold text-lg text-slate-900">{selectedProd.stock}</div>
          </div>
          <div>
            <div className="mono text-[10px] uppercase text-slate-500">30-Day IN Total</div>
            <div className="mono font-bold text-lg text-[var(--green)]">+{in30d}</div>
          </div>
          <div>
            <div className="mono text-[10px] uppercase text-slate-500">30-Day OUT Total</div>
            <div className="mono font-bold text-lg text-[var(--red)]">-{out30d}</div>
          </div>
        </div>

        {/* Movement Rows Feed */}
        <div className="divide-y divide-[var(--line)] max-h-[460px] overflow-y-auto">
          {selectedMovements.map(m => (
            <div key={m.id} className="p-4 flex items-center justify-between hover:bg-slate-50">
              <div className="flex items-center gap-3">
                <div className={`p-2 rounded-full ${m.type === 'IN' ? 'bg-[var(--green-soft)] text-[var(--green)]' : 'bg-[var(--red-soft)] text-[var(--red)]'}`}>
                  {m.type === 'IN' ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
                </div>
                <div>
                  <div className="font-medium text-xs text-slate-800">{m.ref}</div>
                  <div className="mono text-[10px] text-slate-400">{m.date} · ID: {m.id}</div>
                </div>
              </div>
              <div className="text-right mono">
                <div className={`font-bold text-sm ${m.type === 'IN' ? 'text-[var(--green)]' : 'text-[var(--red)]'}`}>
                  {m.type === 'IN' ? '+' : ''}{m.delta}
                </div>
                <div className="text-[10px] text-slate-500">Balance: {m.balance}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
