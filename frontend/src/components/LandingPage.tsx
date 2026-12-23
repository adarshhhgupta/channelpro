import React, { useState } from 'react';
import { ArrowRight, Boxes, Check, ChevronDown, ClipboardList, Landmark, Menu, Minus, UserCog, X } from 'lucide-react';
import { Journey } from './Journey';
import { ThemeToggle } from './ThemeToggle';
import { OrderRun } from './OrderRun';
import { Reveal, ScrollProgressBar, useScrolled } from './ScrollEffects';
import { WhoSeesWhat, type DemoRole } from './WhoSeesWhat';
import { PLANS, PlanId, TRIAL_DAYS } from '../workspace/engine';

interface Props {
  onEnterApp: (role?: string) => void;
  onStartTrial: (plan?: PlanId) => void;
  onLogin: () => void;
  /** Opens the demo, straight in as one person when a role is given. */
  onTryDemo: (as?: DemoRole) => void;
  hasSession?: boolean;
}

const COMPARE: [string, string, string][] = [
  ['Taking orders', 'Phone calls and WhatsApp messages, copied into a notebook', 'Shops and salespeople book orders; you approve in one tap'],
  ['Stock', 'Counted when something runs out', 'Updated with every order and delivery, per godown, with space left'],
  ['Credit', 'You remember who owes what', 'Every bill has a due date; over-limit and overdue orders are held'],
  ['Cash with staff', 'Handed over at night; mistakes found later', 'Every collection is recorded with a receipt until it reaches the bank'],
  ['Staff', 'Calls to check who came and what got done', 'Phone attendance, task lists, and a report from each person every evening'],
  ['Profit', 'Known after the CA closes the books', 'This month’s profit, by product, on one page'],
  ['Manufacturers', 'Chasing dispatch on the phone', 'They accept and update your orders in their own portal'],
];

const PROS = [
  'Less money lost to forgotten bills and unrecorded cash',
  'Know where every staff member is on their work, without calling',
  'Stock and godown space you can trust, so fewer stock-outs and overflows',
  'Shops and manufacturers serve themselves, so fewer calls for you',
  'Works on any phone browser; no app install or hardware needed',
];

const CONS = [
  'Your team needs a smartphone with internet to record work as it happens',
  'Setup takes an afternoon: products, shops, opening stock and staff',
  'It is a monthly cost, unlike a notebook',
  'It only knows what people record; skipped entries mean wrong numbers',
  'WhatsApp orders and online payments need your own WhatsApp Business and Razorpay accounts',
];

const FAQ = [
  ['Can my staff see my prices or profit?', 'No. Staff never see selling prices, costs or profit. Delivery and collection staff see only the amount a shop has to pay, because they collect it.'],
  ['How do staff log in?', 'You add them with their mobile number and ChannelPro gives a 6-digit PIN. They log in with your workspace code, their number and the PIN. You can reset or switch off a login at any time.'],
  ['Is my data separate from other distributors?', 'Yes. Every distributor gets their own workspace. Your staff, shops and suppliers can only see your workspace, and only the parts meant for them.'],
  ['What happens after the free trial?', `The trial lasts ${TRIAL_DAYS} days with full access. After that your data stays safe and visible, and new entries are paused until you choose a plan.`],
  ['Do I still need Tally or my CA?', 'ChannelPro runs daily operations and shows your profit. Keep your CA for GST filing and statutory accounts; ChannelPro’s books and exports make their work faster.'],
  ['Does it work on a slow connection?', 'Yes. Screens are light and work in any phone browser. A good connection is needed to save entries.'],
];

const rupee = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN')}`;

export const LandingPage: React.FC<Props> = ({ onEnterApp, onStartTrial, onLogin, onTryDemo, hasSession }) => {
  const scrolled = useScrolled();
  const [menu, setMenu] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const links = [
    ['#how', 'How it works'],
    ['#roles', 'For your team'],
    ['#compare', 'Why ChannelPro'],
    ['#pricing', 'Pricing'],
    ['#faq', 'FAQ'],
  ];

  return (
    <div className="min-h-screen text-[var(--ink)] overflow-x-clip">
      <nav className={`landing-nav ${scrolled ? 'is-scrolled' : ''} fixed top-0 left-0 right-0 z-50 flex items-center justify-between px-4 sm:px-10 py-3.5 sm:py-4 bg-[rgba(250,250,247,0.86)] backdrop-blur-md border-b border-[var(--line)]`}>
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 border-[1.5px] border-[var(--ink)] flex items-center justify-center mono text-[11px] font-medium">C</div>
          <span className="display font-semibold text-[15px] tracking-tight">ChannelPro</span>
        </div>
        <div className="hidden lg:flex gap-7 text-[13.5px] text-[var(--ink-soft)]">
          {links.map(([href, label]) => (
            <a key={href} href={href} className="hover:text-[var(--ink)] transition-colors">{label}</a>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle compact />
          <button onClick={() => onEnterApp('distributor')} className="hidden md:inline-flex px-3.5 py-2 text-[13px] font-medium hover:opacity-70">
            Live demo
          </button>
          <button onClick={onLogin} className="hidden sm:inline-flex px-3.5 py-2 text-[13px] font-medium hover:opacity-70">
            {hasSession ? 'Open my workspace' : 'Log in'}
          </button>
          <button onClick={() => onStartTrial()} className="px-3.5 sm:px-[18px] py-2 bg-[var(--ink)] text-[var(--paper)] rounded-md text-[12.5px] sm:text-[13px] font-medium hover:opacity-90 whitespace-nowrap">
            Start free trial
          </button>
          <button className="lg:hidden p-1.5" onClick={() => setMenu(!menu)} aria-label="Menu">
            {menu ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
        <ScrollProgressBar />
        {menu && (
          <div className="lg:hidden absolute top-full left-0 right-0 bg-[var(--panel)] border-b border-[var(--line)] shadow-lg flex flex-col p-3">
            {links.map(([href, label]) => (
              <a key={href} href={href} onClick={() => setMenu(false)} className="px-3 py-2.5 text-[14px]">{label}</a>
            ))}
            <button onClick={onLogin} className="px-3 py-2.5 text-[14px] text-left">{hasSession ? 'Open my workspace' : 'Log in'}</button>
            <button onClick={() => onEnterApp('distributor')} className="px-3 py-2.5 text-[14px] text-left">See the live demo</button>
          </div>
        )}
      </nav>

      {/* Hero */}
      <section className="max-w-[1180px] mx-auto px-4 sm:px-8 pt-24 sm:pt-32 pb-12 sm:pb-20 grid grid-cols-1 lg:grid-cols-[1.05fr_0.95fr] gap-x-14 gap-y-8 lg:gap-y-7">
        <Reveal className="lg:self-end">
          <div className="mono text-[11px] tracking-wider uppercase text-[var(--slate)] mb-3 sm:mb-4">For FMCG, pharma and food distributors</div>
          <h1 className="display font-semibold text-3xl sm:text-5xl lg:text-[56px] leading-[1.08] tracking-tight m-0">
            Run your whole distribution business from your phone.
          </h1>
          <p className="mt-4 sm:mt-5 text-sm sm:text-[16px] leading-relaxed text-[var(--ink-soft)] max-w-[480px]">
            Orders, stock, godown space, deliveries, collections and your team — in one place. Every staff member, retail shop and manufacturer gets their own login, and only you see the money.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 mt-6 sm:mt-8">
            <button onClick={() => onStartTrial()} className="px-6 py-3 bg-[var(--ink)] text-[var(--paper)] rounded-md text-[14px] font-medium inline-flex items-center justify-center gap-2 hover:opacity-90">
              Start {TRIAL_DAYS}-day free trial <ArrowRight size={16} />
            </button>
            <button onClick={() => onTryDemo()} className="px-6 py-3 border border-[var(--line-strong)] rounded-md text-[14px] font-medium hover:bg-[var(--panel-2)]">
              Try the demo workspace
            </button>
          </div>
          <p className="mt-3 text-[12.5px] text-[var(--ink-faint)]">No card needed · set up in an afternoon · cancel any time</p>
        </Reveal>
        <Reveal delay={140} className="lg:col-start-2 lg:row-start-1 lg:row-span-2 lg:self-center">
          <OrderRun onTryDemo={() => onTryDemo()} />
        </Reveal>
        <Reveal delay={60} className="lg:self-start">
          <div className="pt-5 border-t border-[var(--line)]">
            <div className="mono text-[10.5px] tracking-wider uppercase text-[var(--slate)] mb-2.5">Open the full live demo as</div>
            <div className="flex flex-wrap gap-2">
              {([
                ['distributor', 'Distributor'],
                ['retailer', 'Retailer'],
                ['warehouse_staff', 'Warehouse'],
                ['manufacturer', 'Manufacturer'],
              ] as const).map(([r, label]) => (
                <button key={r} onClick={() => onEnterApp(r)} className="px-3.5 py-2 border border-[var(--line)] rounded-md text-[13px] font-medium hover:bg-[var(--panel-2)] hover:border-[var(--line-strong)] transition-colors">
                  {label} view
                </button>
              ))}
            </div>
            <p className="mt-2 text-[12px] text-[var(--ink-faint)]">Every tool: forecast, auto-reorder, WhatsApp orders, clearance, receivables and Tally-style books.</p>
          </div>
        </Reveal>
      </section>

      <Journey onOpenDemo={() => onEnterApp('distributor')} />

      {/* How it works */}
      <section id="how" className="border-t border-[var(--line)] bg-[var(--panel)]">
        <div className="max-w-[1180px] mx-auto px-4 sm:px-8 py-14 sm:py-20">
          <Reveal className="max-w-[620px] mb-10">
            <div className="mono text-[11px] tracking-wider uppercase text-[var(--slate)] mb-3">How it works</div>
            <h2 className="display text-2xl sm:text-3xl font-semibold m-0 leading-snug">From sign-up to a working team in one afternoon.</h2>
          </Reveal>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { n: '1', t: 'Set up your business', b: 'Add your godowns with their capacity, the manufacturers you buy from, your products with prices, and the shops you supply.', i: <Boxes size={18} /> },
              { n: '2', t: 'Give everyone a login', b: 'Add staff by role. Each gets a PIN for their phone. Shops and manufacturers can get their own portals too.', i: <UserCog size={18} /> },
              { n: '3', t: 'Work flows through it', b: 'Orders come in, you approve, stock and bills update, deliveries and collections are recorded where they happen.', i: <ClipboardList size={18} /> },
              { n: '4', t: 'You see everything', b: 'Attendance, tasks, cash with staff, who owes what, godown space and this month’s profit, on one dashboard.', i: <Landmark size={18} /> },
            ].map((s, i) => (
              <Reveal key={s.n} delay={i * 80}>
                <div className="h-full rounded-lg border border-[var(--line)] p-5 bg-[var(--paper)]">
                  <div className="flex items-center justify-between mb-4">
                    <span className="w-9 h-9 rounded-full bg-[var(--ink)] text-[var(--paper)] flex items-center justify-center display font-semibold">{s.n}</span>
                    <span className="text-[var(--ink-faint)]">{s.i}</span>
                  </div>
                  <div className="display font-semibold text-[16px]">{s.t}</div>
                  <p className="text-[13.5px] text-[var(--ink-soft)] mt-1.5 leading-relaxed">{s.b}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Roles */}
      <section id="roles" className="border-t border-[var(--line)] bg-[var(--panel)]">
        <div className="max-w-[1180px] mx-auto px-4 sm:px-8 py-14 sm:py-20">
          <Reveal className="max-w-[620px] mb-10">
            <div className="mono text-[11px] tracking-wider uppercase text-[var(--slate)] mb-3">Built for everyone in your business</div>
            <h2 className="display text-2xl sm:text-3xl font-semibold m-0 leading-snug">Each person sees their own work. Only you see cost and profit.</h2>
          </Reveal>
          <Reveal>
            <WhoSeesWhat onOpenAs={onTryDemo} />
          </Reveal>
        </div>
      </section>

      {/* Comparison */}
      <section id="compare" className="border-t border-[var(--line)]">
        <div className="max-w-[1180px] mx-auto px-4 sm:px-8 py-14 sm:py-20">
          <Reveal className="max-w-[620px] mb-8">
            <div className="mono text-[11px] tracking-wider uppercase text-[var(--slate)] mb-3">The regular way vs ChannelPro</div>
            <h2 className="display text-2xl sm:text-3xl font-semibold m-0 leading-snug">Same business. A system underneath it.</h2>
          </Reveal>
          <Reveal>
            <div className="rounded-lg border border-[var(--line)] overflow-hidden bg-[var(--panel)]">
              <div className="hidden sm:grid grid-cols-[180px_1fr_1fr] text-[12px] font-semibold uppercase tracking-wider">
                <div className="p-4" />
                <div className="p-4 bg-[var(--red-soft)] text-[var(--red)]">The regular way</div>
                <div className="p-4 bg-[var(--green-soft)] text-[var(--green)]">With ChannelPro</div>
              </div>
              {COMPARE.map(([what, before, after]) => (
                <div key={what} className="grid sm:grid-cols-[180px_1fr_1fr] border-t border-[var(--line)] text-[13.5px]">
                  <div className="p-4 font-semibold">{what}</div>
                  <div className="px-4 pb-2 sm:p-4 text-[var(--ink-soft)] flex gap-2"><X size={15} className="text-[var(--red)] shrink-0 mt-0.5" /> {before}</div>
                  <div className="px-4 pb-4 sm:p-4 flex gap-2"><Check size={15} className="text-[var(--green)] shrink-0 mt-0.5" /> {after}</div>
                </div>
              ))}
            </div>
          </Reveal>

          <div className="grid md:grid-cols-2 gap-5 mt-10">
            <Reveal>
              <div className="h-full rounded-lg border border-[var(--line)] p-6 bg-[var(--panel)]">
                <div className="display font-semibold text-[17px] mb-4">Why it is worth it</div>
                <ul className="space-y-3 text-[13.5px]">
                  {PROS.map((p) => (
                    <li key={p} className="flex gap-2.5"><Check size={16} className="text-[var(--green)] shrink-0 mt-0.5" /> {p}</li>
                  ))}
                </ul>
              </div>
            </Reveal>
            <Reveal delay={100}>
              <div className="h-full rounded-lg border border-[var(--line)] p-6 bg-[var(--panel)]">
                <div className="display font-semibold text-[17px] mb-4">What to keep in mind</div>
                <ul className="space-y-3 text-[13.5px] text-[var(--ink-soft)]">
                  {CONS.map((p) => (
                    <li key={p} className="flex gap-2.5"><Minus size={16} className="text-[var(--amber)] shrink-0 mt-0.5" /> {p}</li>
                  ))}
                </ul>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="border-t border-[var(--line)] bg-[var(--panel)]">
        <div className="max-w-[1180px] mx-auto px-4 sm:px-8 py-14 sm:py-20">
          <Reveal className="text-center max-w-[620px] mx-auto mb-10">
            <div className="mono text-[11px] tracking-wider uppercase text-[var(--slate)] mb-3">Pricing</div>
            <h2 className="display text-2xl sm:text-3xl font-semibold m-0 leading-snug">Start free for {TRIAL_DAYS} days. Pick a plan when you are sure.</h2>
            <p className="text-[14px] text-[var(--ink-soft)] mt-3">Prices exclude GST. Every plan includes the owner dashboard, staff logins with attendance and day reports, and free updates.</p>
          </Reveal>
          <div className="grid md:grid-cols-3 gap-5 items-stretch">
            {PLANS.map((p, i) => {
              const featured = p.id === 'growth';
              return (
                <Reveal key={p.id} delay={i * 80}>
                  <div className={`h-full rounded-xl p-6 flex flex-col border ${featured ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--paper)] shadow-xl' : 'border-[var(--line)] bg-[var(--paper)]'}`}>
                    <div className="flex items-center justify-between">
                      <span className="display font-semibold text-[18px]">{p.name}</span>
                      {featured && <span className="text-[11px] px-2 py-0.5 rounded-full bg-[var(--accent)] text-[#1C2624] font-semibold">Most popular</span>}
                    </div>
                    <p className={`text-[13px] mt-1 ${featured ? 'opacity-75' : 'text-[var(--ink-soft)]'}`}>{p.tagline}</p>
                    <div className="mt-5 display text-[34px] font-semibold tracking-tight">
                      {p.pricePerMonth ? rupee(p.pricePerMonth) : 'Let’s talk'}
                      {p.pricePerMonth && <span className={`text-[14px] font-normal ${featured ? 'opacity-70' : 'text-[var(--ink-soft)]'}`}> /month</span>}
                    </div>
                    {p.pricePerMonth && <div className={`text-[12px] ${featured ? 'opacity-70' : 'text-[var(--ink-faint)]'}`}>about {rupee(Math.round(p.pricePerMonth / 30 / 100) * 100)} a day</div>}
                    <ul className="mt-5 space-y-2.5 text-[13.5px] flex-1">
                      {p.features.map((f) => (
                        <li key={f} className="flex gap-2"><Check size={16} className={`shrink-0 mt-0.5 ${featured ? 'text-[var(--accent)]' : 'text-[var(--green)]'}`} /> {f}</li>
                      ))}
                    </ul>
                    <button
                      onClick={() => onStartTrial(p.id)}
                      className={`mt-6 h-11 rounded-md text-[14px] font-medium ${featured ? 'bg-[var(--accent)] text-[#1C2624] hover:opacity-90' : 'border border-[var(--line-strong)] hover:bg-[var(--panel-2)]'}`}
                    >
                      {p.pricePerMonth ? 'Start free trial' : 'Start trial, then talk to us'}
                    </button>
                  </div>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="border-t border-[var(--line)]">
        <div className="max-w-[820px] mx-auto px-4 sm:px-8 py-14 sm:py-20">
          <Reveal className="mb-8">
            <div className="mono text-[11px] tracking-wider uppercase text-[var(--slate)] mb-3">Questions</div>
            <h2 className="display text-2xl sm:text-3xl font-semibold m-0">Things distributors usually ask</h2>
          </Reveal>
          <div className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
            {FAQ.map(([q, a], i) => (
              <div key={q}>
                <button onClick={() => setOpenFaq(openFaq === i ? null : i)} className="w-full flex items-center justify-between gap-4 py-4 text-left text-[15px] font-medium" aria-expanded={openFaq === i}>
                  {q}
                  <ChevronDown size={18} className={`shrink-0 transition-transform ${openFaq === i ? 'rotate-180' : ''}`} />
                </button>
                {openFaq === i && <p className="pb-4 text-[14px] text-[var(--ink-soft)] leading-relaxed">{a}</p>}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Closing CTA */}
      <div className="py-12 sm:py-20 px-4 sm:px-8 border-t border-[var(--line)]">
        <Reveal className="max-w-[1180px] mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-6 rounded-xl p-6 sm:p-10 bg-[var(--ink)] text-[var(--paper)]">
          <div>
            <h3 className="display text-xl sm:text-2xl font-semibold m-0 mb-2">Put your distribution business on one screen.</h3>
            <p className="opacity-75 text-sm m-0 max-w-[440px]">Free for {TRIAL_DAYS} days. Add your first godown, a few products and one staff member, and see the difference by evening.</p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2 w-full md:w-auto">
            <button onClick={() => onStartTrial()} className="px-6 py-3 rounded-md bg-[var(--accent)] text-[#1C2624] text-[14px] font-semibold">Start free trial</button>
            <button onClick={onLogin} className="px-6 py-3 rounded-md border border-white/30 text-[14px] font-medium">Log in</button>
          </div>
        </Reveal>
        <footer className="max-w-[1180px] mx-auto mt-10 flex flex-col sm:flex-row justify-between gap-2 text-[12px] text-[var(--ink-faint)]">
          <span>© {new Date().getFullYear()} ChannelPro · Made in Bengaluru for Indian distributors</span>
          <button onClick={() => onEnterApp('distributor')} className="hover:text-[var(--ink)] text-left">Open the full live demo</button>
        </footer>
      </div>
    </div>
  );
};
