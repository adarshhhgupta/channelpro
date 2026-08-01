import React, { useState, useEffect } from 'react';

interface Props {
  onEnterApp: (role?: string) => void;
}

export const LandingPage: React.FC<Props> = ({ onEnterApp }) => {
  const sampleRows = [
    { id: 'PO-2214', name: 'Sri Krishna Stores', amt: '₹12,400', status: 'cleared', label: 'CLEARED' },
    { id: 'PO-2215', name: 'New Milan Traders', amt: '₹8,150', status: 'held', label: 'AWAITING PAY' },
    { id: 'PO-2216', name: 'Raghav Agencies', amt: '₹21,000', status: 'blocked', label: 'OVER LIMIT' },
    { id: 'PO-2217', name: 'Venkatesh Enterprises', amt: '₹34,600', status: 'cleared', label: 'CLEARED' },
    { id: 'PO-2218', name: 'Annapurna Bazaar', amt: '₹6,300', status: 'cleared', label: 'CLEARED' },
    { id: 'PO-2219', name: 'Ferozepur General Store', amt: '₹9,800', status: 'held', label: 'EXCEPTION REQ' },
    { id: 'PO-2220', name: 'Om Sai Distributors', amt: '₹15,750', status: 'cleared', label: 'CLEARED' },
    { id: 'PO-2221', name: 'Balaji Traders', amt: '₹4,200', status: 'cleared', label: 'CLEARED' },
  ];

  const [visibleRows, setVisibleRows] = useState(sampleRows.slice(0, 6));
  const [index, setIndex] = useState(6);

  useEffect(() => {
    const timer = setInterval(() => {
      const nextRow = sampleRows[index % sampleRows.length];
      setVisibleRows(prev => {
        const updated = [...prev, { ...nextRow, id: `PO-${2222 + Math.floor(Math.random()*50)}` }];
        return updated.length > 8 ? updated.slice(1) : updated;
      });
      setIndex(prev => prev + 1);
    }, 2400);
    return () => clearInterval(timer);
  }, [index]);

  return (
    <div className="min-h-screen text-[var(--ink)]">
      {/* Nav */}
      <nav className="fixed top-0 left-0 right-0 z-50 flex items-center justify-between px-10 py-5 bg-[rgba(250,250,247,0.86)] backdrop-blur-md border-b border-[var(--line)]">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 border-[1.5px] border-[var(--ink)] flex items-center justify-center mono text-[11px] font-medium">
            C
          </div>
          <span className="display font-semibold text-[15px] tracking-tight">ChannelPro</span>
        </div>
        <div className="hidden md:flex gap-8 text-[13.5px] text-[var(--ink-soft)]">
          <a href="#product" className="hover:text-[var(--ink)] transition-colors">Product</a>
          <a href="#compare" className="hover:text-[var(--ink)] transition-colors">Why ChannelPro</a>
          <a href="#billing" className="hover:text-[var(--ink)] transition-colors">Billing</a>
          <a href="#company" className="hover:text-[var(--ink)] transition-colors">Company</a>
        </div>
        <button 
          onClick={() => onEnterApp('distributor')}
          className="px-[18px] py-[9px] bg-[var(--ink)] text-[var(--paper)] rounded-sm text-[13px] font-medium mono hover:opacity-90 transition-opacity"
        >
          LAUNCH_PLATFORM →
        </button>
      </nav>

      {/* Hero */}
      <section className="max-w-[1180px] mx-auto px-8 pt-36 pb-24 grid grid-cols-1 lg:grid-cols-[1.05fr_0.95fr] gap-14 items-center">
        <div>
          <div className="mono text-[11px] tracking-wider uppercase text-[var(--slate)] mb-4">
            MANIFEST 001 · DISTRIBUTOR OPERATIONS
          </div>
          <h1 className="display font-semibold text-4xl sm:text-5xl lg:text-6xl leading-[1.08] tracking-tight text-[var(--ink)] m-0">
            The ledger your<br />supply chain<br />doesn't have yet.
          </h1>
          <p className="mt-5 text-[15.5px] leading-relaxed text-[var(--ink-soft)] max-w-[440px]">
            Every order, every payment, every dispatch decision — logged the moment it happens, instead of scattered across WhatsApp threads and phone calls.
          </p>
          <div className="flex gap-3 mt-[30px]">
            <button 
              onClick={() => onEnterApp('distributor')}
              className="px-[22px] py-3 bg-[var(--ink)] text-[var(--paper)] rounded-sm text-[13.5px] font-medium mono"
            >
              DISTRIBUTOR_VIEW →
            </button>
            <button 
              onClick={() => onEnterApp('retailer')}
              className="px-[22px] py-3 border border-[var(--ink)] rounded-sm text-[13.5px] font-medium mono text-[var(--ink)] hover:bg-slate-100 transition-colors"
            >
              RETAILER_VIEW
            </button>
          </div>
        </div>

        {/* Live Manifest Feed Terminal */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-sm shadow-xl overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--line)] bg-[#FCFCFA]">
            <span className="mono text-[11.5px] text-[var(--ink-soft)]">live_order_feed.log</span>
            <div className="flex gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--ink-faint)]" />
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--ink-faint)]" />
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--ink-faint)]" />
            </div>
          </div>
          <div className="h-[280px] overflow-y-auto p-0">
            {visibleRows.map((r, idx) => (
              <div key={`${r.id}-${idx}`} className="flex items-center gap-3 px-4 py-2.5 border-b border-[var(--line)] text-[12.5px] animate-row-in">
                <span className="mono text-[var(--ink-faint)] w-[64px] shrink-0">{r.id}</span>
                <span className="flex-1 font-medium truncate">{r.name}</span>
                <span className="mono text-[var(--ink-soft)] w-[68px] text-right">{r.amt}</span>
                <span className={`mono text-[10.5px] px-2 py-0.5 rounded-sm w-[96px] text-center shrink-0 badge ${r.status === 'cleared' ? 'good' : r.status === 'held' ? 'warn' : 'bad'}`}>
                  {r.label}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Compare Section */}
      <div className="bg-[var(--panel)] border-t border-b border-[var(--line)]" id="compare">
        <div className="max-w-[1180px] mx-auto px-8 py-20">
          <div className="max-w-[560px] mb-12">
            <div className="mono text-[11px] tracking-wider uppercase text-[var(--slate)] mb-3.5">
              BEFORE / AFTER
            </div>
            <h2 className="display text-2xl sm:text-3xl font-semibold m-0 leading-snug">
              Same job. Different system underneath.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Without ChannelPro */}
            <div className="border border-[var(--line)] rounded-sm overflow-hidden">
              <div className="px-[18px] py-3.5 bg-[var(--red-soft)] text-[var(--red)] mono text-[11.5px] uppercase tracking-wider font-semibold">
                Without ChannelPro
              </div>
              <div className="flex gap-2.5 items-start p-[18px] border-t border-[var(--line)] text-[13.5px]">
                <span className="mono text-[var(--red)] font-semibold">×</span>
                <span className="text-[var(--ink-soft)] leading-relaxed">Retailer orders arrive across a dozen WhatsApp chats — nothing aggregated, nothing forecasted.</span>
              </div>
              <div className="flex gap-2.5 items-start p-[18px] border-t border-[var(--line)] text-[13.5px]">
                <span className="mono text-[var(--red)] font-semibold">×</span>
                <span className="text-[var(--ink-soft)] leading-relaxed">Stock goes out before payment is confirmed, discovered only at month-end reconciliation.</span>
              </div>
              <div className="flex gap-2.5 items-start p-[18px] border-t border-[var(--line)] text-[13.5px]">
                <span className="mono text-[var(--red)] font-semibold">×</span>
                <span className="text-[var(--ink-soft)] leading-relaxed">Damaged returns pile up with no record of which manufacturer owes credit for what.</span>
              </div>
              <div className="flex gap-2.5 items-start p-[18px] border-t border-[var(--line)] text-[13.5px]">
                <span className="mono text-[var(--red)] font-semibold">×</span>
                <span className="text-[var(--ink-soft)] leading-relaxed">Manufacturer dispatch delays get blamed on the distributor by an angry retailer.</span>
              </div>
            </div>

            {/* With ChannelPro */}
            <div className="border border-[var(--line)] rounded-sm overflow-hidden">
              <div className="px-[18px] py-3.5 bg-[var(--green-soft)] text-[var(--green)] mono text-[11.5px] uppercase tracking-wider font-semibold">
                With ChannelPro
              </div>
              <div className="flex gap-2.5 items-start p-[18px] border-t border-[var(--line)] text-[13.5px]">
                <span className="mono text-[var(--green)] font-semibold">✓</span>
                <span className="text-[var(--ink-soft)] leading-relaxed">Every retailer's demand aggregated into one forecasted view, per SKU, per retailer.</span>
              </div>
              <div className="flex gap-2.5 items-start p-[18px] border-t border-[var(--line)] text-[13.5px]">
                <span className="mono text-[var(--green)] font-semibold">✓</span>
                <span className="text-[var(--ink-soft)] leading-relaxed">Dispatch approval gated on payment terms, with a logged exception path for real edge cases.</span>
              </div>
              <div className="flex gap-2.5 items-start p-[18px] border-t border-[var(--line)] text-[13.5px]">
                <span className="mono text-[var(--green)] font-semibold">✓</span>
                <span className="text-[var(--ink-soft)] leading-relaxed">Returns batched and tracked straight through to manufacturer credit reconciliation.</span>
              </div>
              <div className="flex gap-2.5 items-start p-[18px] border-t border-[var(--line)] text-[13.5px]">
                <span className="mono text-[var(--green)] font-semibold">✓</span>
                <span className="text-[var(--ink-soft)] leading-relaxed">Manufacturer dispatch status visible to everyone — delays are never a mystery.</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Closing CTA */}
      <div className="py-20 px-8">
        <div className="max-w-[1180px] mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-6 border border-[var(--ink)] p-10 bg-[var(--panel)]">
          <div>
            <h3 className="display text-2xl font-semibold m-0 mb-2">Run your own manifest.</h3>
            <p className="text-[var(--ink-soft)] text-sm m-0 max-w-[400px]">
              A short interactive walkthrough using your product categories and a handful of your actual retailers.
            </p>
          </div>
          <button 
            onClick={() => onEnterApp('distributor')}
            className="px-[22px] py-3 bg-[var(--ink)] text-[var(--paper)] rounded-sm text-[13.5px] font-medium mono"
          >
            ENTER_LIVE_PLATFORM →
          </button>
        </div>
      </div>
    </div>
  );
};
