import React, { useState, useEffect } from 'react';
import { ThemeToggle } from './ThemeToggle';
import { TiltCard } from './TiltCard';
import { SupplyNetwork3D } from './SupplyNetwork3D';
import { Reveal, ScrollProgressBar, useScrollProgress } from './ScrollEffects';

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

  const { progress, scrolled } = useScrollProgress();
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
    <div className="min-h-screen text-[var(--ink)] overflow-x-hidden">
      {/* Responsive Nav */}
      <nav className={`landing-nav ${scrolled ? 'is-scrolled' : ''} fixed top-0 left-0 right-0 z-50 flex items-center justify-between px-4 sm:px-10 py-3.5 sm:py-5 bg-[rgba(250,250,247,0.86)] backdrop-blur-md border-b border-[var(--line)]`}>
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
        <div className="flex items-center gap-2 sm:gap-3">
          <ThemeToggle compact />
          <button 
            onClick={() => onEnterApp('distributor')}
            className="px-3.5 sm:px-[18px] py-2 sm:py-[9px] bg-[var(--ink)] text-[var(--paper)] rounded-sm text-[12px] sm:text-[13px] font-medium mono hover:opacity-90 transition-opacity whitespace-nowrap"
          >
            LAUNCH_PLATFORM →
          </button>
        </div>
        <ScrollProgressBar progress={progress} />
      </nav>

      {/* Responsive Hero */}
      <section className="max-w-[1180px] mx-auto px-4 sm:px-8 pt-24 sm:pt-36 pb-12 sm:pb-24 grid grid-cols-1 lg:grid-cols-[1.05fr_0.95fr] gap-8 sm:gap-14 items-center">
        <Reveal>
          <div className="mono text-[11px] tracking-wider uppercase text-[var(--slate)] mb-3 sm:mb-4">
            MANIFEST 001 · DISTRIBUTOR OPERATIONS
          </div>
          <h1 className="display font-semibold text-3xl sm:text-5xl lg:text-6xl leading-[1.08] tracking-tight text-[var(--ink)] m-0">
            The ledger your<br />supply chain<br />doesn't have yet.
          </h1>
          <p className="mt-4 sm:mt-5 text-sm sm:text-[15.5px] leading-relaxed text-[var(--ink-soft)] max-w-[440px]">
            Every order, every payment, every dispatch decision — logged the moment it happens, instead of scattered across WhatsApp threads and phone calls.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 mt-6 sm:mt-[30px]">
            <button 
              onClick={() => onEnterApp('distributor')}
              className="px-[22px] py-3 bg-[var(--ink)] text-[var(--paper)] rounded-sm text-[13.5px] font-medium mono text-center"
            >
              DISTRIBUTOR_VIEW →
            </button>
            <button 
              onClick={() => onEnterApp('retailer')}
              className="px-[22px] py-3 border border-[var(--ink)] rounded-sm text-[13.5px] font-medium mono text-[var(--ink)] hover:bg-slate-100 transition-colors text-center"
            >
              RETAILER_VIEW
            </button>
          </div>
        </Reveal>

        {/* Live Manifest Feed Terminal Card */}
        <Reveal delay={140}>
        <TiltCard max={4} className="bg-[var(--panel)] border border-[var(--line)] rounded-sm shadow-xl overflow-hidden w-full">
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
              <div key={`${r.id}-${idx}`} className="flex items-center gap-2 sm:gap-3 px-3 sm:px-4 py-2.5 border-b border-[var(--line)] text-[12px] sm:text-[12.5px] animate-row-in">
                <span className="mono text-[var(--ink-faint)] w-[58px] sm:w-[64px] shrink-0 text-[11px] sm:text-xs">{r.id}</span>
                <span className="flex-1 font-medium truncate text-xs sm:text-sm">{r.name}</span>
                <span className="mono text-[var(--ink-soft)] w-[60px] sm:w-[68px] text-right text-[11px] sm:text-xs">{r.amt}</span>
                <span className={`mono text-[9.5px] sm:text-[10.5px] px-1.5 sm:px-2 py-0.5 rounded-sm w-[80px] sm:w-[96px] text-center shrink-0 badge ${r.status === 'cleared' ? 'good' : r.status === 'held' ? 'warn' : 'bad'}`}>
                  {r.label}
                </span>
              </div>
            ))}
          </div>
        </TiltCard>
        </Reveal>
      </section>

      {/* 3D network: how goods and money move through the channel */}
      <section className="border-t border-[var(--line)]" id="product">
        <div className="max-w-[1180px] mx-auto px-4 sm:px-8 py-12 sm:py-16 grid grid-cols-1 lg:grid-cols-[1.25fr_0.75fr] gap-8 lg:gap-12 items-center">
          <Reveal>
          <div className="relative h-[320px] sm:h-[400px] rounded-sm border border-[var(--line)] bg-[var(--panel)] overflow-hidden">
            <SupplyNetwork3D />
            <div className="absolute left-3 bottom-3 mono text-[10px] text-[var(--ink-faint)] pointer-events-none">
              drag to rotate · hover a node
            </div>
          </div>
          </Reveal>
          <Reveal delay={120}>
            <div className="mono text-[11px] tracking-wider uppercase text-[var(--slate)] mb-3">THE CHANNEL, ONE LEDGER</div>
            <h2 className="display text-xl sm:text-3xl font-semibold m-0 leading-snug">
              You sit in the middle. ChannelPro keeps both sides in step.
            </h2>
            <p className="mt-3 text-sm text-[var(--ink-soft)] leading-relaxed">
              Stock arrives from manufacturers, leaves for retailers only when payment terms allow it, and money flows back on the same record.
            </p>
            <ul className="mt-5 space-y-2.5 text-[13px]">
              <li className="flex items-center gap-2.5">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: '#C9A15C' }} />
                <span><span className="font-semibold">Inbound stock</span> <span className="text-[var(--ink-soft)]">— POs and goods receipts from manufacturers</span></span>
              </li>
              <li className="flex items-center gap-2.5">
                <span className="w-2.5 h-2.5 rounded-full shrink-0 bg-[var(--green)]" />
                <span><span className="font-semibold">Payment-gated dispatch</span> <span className="text-[var(--ink-soft)]">— orders out to retailers</span></span>
              </li>
              <li className="flex items-center gap-2.5">
                <span className="w-2 h-2 rounded-full shrink-0 bg-[var(--slate)]" />
                <span><span className="font-semibold">Payments</span> <span className="text-[var(--ink-soft)]">— collected and reconciled back to the hub</span></span>
              </li>
            </ul>
          </Reveal>
        </div>
      </section>

      {/* Compare Section */}
      <div className="bg-[var(--panel)] border-t border-b border-[var(--line)]" id="compare">
        <div className="max-w-[1180px] mx-auto px-4 sm:px-8 py-12 sm:py-20">
          <Reveal className="max-w-[560px] mb-8 sm:mb-12">
            <div className="mono text-[11px] tracking-wider uppercase text-[var(--slate)] mb-3">
              BEFORE / AFTER
            </div>
            <h2 className="display text-xl sm:text-3xl font-semibold m-0 leading-snug">
              Same job. Different system underneath.
            </h2>
          </Reveal>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Without ChannelPro */}
            <Reveal className="border border-[var(--line)] rounded-sm overflow-hidden">
              <div className="px-[18px] py-3.5 bg-[var(--red-soft)] text-[var(--red)] mono text-[11.5px] uppercase tracking-wider font-semibold">
                Without ChannelPro
              </div>
              <div className="flex gap-2.5 items-start p-4 sm:p-[18px] border-t border-[var(--line)] text-xs sm:text-[13.5px]">
                <span className="mono text-[var(--red)] font-semibold">×</span>
                <span className="text-[var(--ink-soft)] leading-relaxed">Retailer orders arrive across a dozen WhatsApp chats — nothing aggregated, nothing forecasted.</span>
              </div>
              <div className="flex gap-2.5 items-start p-4 sm:p-[18px] border-t border-[var(--line)] text-xs sm:text-[13.5px]">
                <span className="mono text-[var(--red)] font-semibold">×</span>
                <span className="text-[var(--ink-soft)] leading-relaxed">Stock goes out before payment is confirmed, discovered only at month-end reconciliation.</span>
              </div>
              <div className="flex gap-2.5 items-start p-4 sm:p-[18px] border-t border-[var(--line)] text-xs sm:text-[13.5px]">
                <span className="mono text-[var(--red)] font-semibold">×</span>
                <span className="text-[var(--ink-soft)] leading-relaxed">Damaged returns pile up with no record of which manufacturer owes credit for what.</span>
              </div>
              <div className="flex gap-2.5 items-start p-4 sm:p-[18px] border-t border-[var(--line)] text-xs sm:text-[13.5px]">
                <span className="mono text-[var(--red)] font-semibold">×</span>
                <span className="text-[var(--ink-soft)] leading-relaxed">Manufacturer dispatch delays get blamed on the distributor by an angry retailer.</span>
              </div>
            </Reveal>

            {/* With ChannelPro */}
            <Reveal delay={120} className="border border-[var(--line)] rounded-sm overflow-hidden">
              <div className="px-[18px] py-3.5 bg-[var(--green-soft)] text-[var(--green)] mono text-[11.5px] uppercase tracking-wider font-semibold">
                With ChannelPro
              </div>
              <div className="flex gap-2.5 items-start p-4 sm:p-[18px] border-t border-[var(--line)] text-xs sm:text-[13.5px]">
                <span className="mono text-[var(--green)] font-semibold">✓</span>
                <span className="text-[var(--ink-soft)] leading-relaxed">Every retailer's demand aggregated into one forecasted view, per SKU, per retailer.</span>
              </div>
              <div className="flex gap-2.5 items-start p-4 sm:p-[18px] border-t border-[var(--line)] text-xs sm:text-[13.5px]">
                <span className="mono text-[var(--green)] font-semibold">✓</span>
                <span className="text-[var(--ink-soft)] leading-relaxed">Dispatch approval gated on payment terms, with a logged exception path for real edge cases.</span>
              </div>
              <div className="flex gap-2.5 items-start p-4 sm:p-[18px] border-t border-[var(--line)] text-xs sm:text-[13.5px]">
                <span className="mono text-[var(--green)] font-semibold">✓</span>
                <span className="text-[var(--ink-soft)] leading-relaxed">Returns batched and tracked straight through to manufacturer credit reconciliation.</span>
              </div>
              <div className="flex gap-2.5 items-start p-4 sm:p-[18px] border-t border-[var(--line)] text-xs sm:text-[13.5px]">
                <span className="mono text-[var(--green)] font-semibold">✓</span>
                <span className="text-[var(--ink-soft)] leading-relaxed">Manufacturer dispatch status visible to everyone — delays are never a mystery.</span>
              </div>
            </Reveal>
          </div>
        </div>
      </div>

      {/* Closing CTA */}
      <div className="py-12 sm:py-20 px-4 sm:px-8">
        <Reveal className="max-w-[1180px] mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-6 border border-[var(--ink)] p-6 sm:p-10 bg-[var(--panel)]">
          <div>
            <h3 className="display text-xl sm:text-2xl font-semibold m-0 mb-2">Run your own manifest.</h3>
            <p className="text-[var(--ink-soft)] text-xs sm:text-sm m-0 max-w-[400px]">
              A short interactive walkthrough using your product categories and a handful of your actual retailers.
            </p>
          </div>
          <button 
            onClick={() => onEnterApp('distributor')}
            className="w-full md:w-auto px-[22px] py-3 bg-[var(--ink)] text-[var(--paper)] rounded-sm text-[13.5px] font-medium mono text-center"
          >
            ENTER_LIVE_PLATFORM →
          </button>
        </Reveal>
      </div>
    </div>
  );
};
