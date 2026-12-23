import React from 'react';

/** Where each vehicle can stand, in the drawing's own units. */
export const STOPS = { factory: 66, inward: 176, godown: 300, shop: 402, bank: 566 } as const;
/** The manufacturer's truck brings stock in; Ravi's van takes it out and carries the money. */
export type TruckStop = 'factory' | 'inward';
export type VanStop = 'godown' | 'shop' | 'bank';
export type GoodsAt = 'none' | 'factory' | 'truck' | 'godown' | 'van' | 'shop';

interface Props {
  truck: TruckStop;
  van: VanStop;
  /** Milliseconds the one that moves needs to get there; 0 puts it there at once. */
  travel: number;
  moving: 'truck' | 'van' | null;
  goods: GoodsAt;
  money: boolean;
  shutterOpen: boolean;
}

const Cartons: React.FC<{ x: number; y: number; show: boolean }> = ({ x, y, show }) => (
  <g className="scene-goods" style={{ opacity: show ? 1 : 0, transform: `translateY(${show ? 0 : -5}px)` }}>
    {[
      [0, 0],
      [15, 0],
      [7.5, -14],
    ].map(([dx, dy]) => (
      <g key={`${dx}${dy}`} transform={`translate(${x + dx} ${y + dy})`}>
        <rect width="14" height="13" rx="1" fill="var(--accent)" stroke="var(--ink)" strokeWidth="1.2" />
        <path d="M0 4.6h14M7 0v4.6" stroke="var(--ink)" strokeWidth="1" fill="none" />
      </g>
    ))}
  </g>
);

const Vehicle: React.FC<{ at: number; travel: number; moving: boolean; cab: string; loaded: boolean; coin?: boolean }> = ({ at, travel, moving, cab, loaded, coin = false }) => (
  <g style={{ transform: `translateX(${at}px)`, transition: `transform ${moving ? travel : 0}ms cubic-bezier(.45, .05, .3, 1)` }} className={moving ? 'scene-van is-moving' : 'scene-van'}>
    <g transform="translate(0 17)">
      <g className="scene-body">
        <Cartons x={-39} y={103} show={loaded} />
        <g stroke="var(--ink)" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round">
          <path d="M-42 116h48v14h-48z" fill="var(--panel)" />
          <path d="M-30 116v14M-18 116v14M-6 116v14" strokeWidth="1" opacity=".5" />
          <path d="M8 130v-29q0-3 3-3h13q3 0 5 3l8 13 5 2q3 1 3 4v10z" fill={cab} />
          <path d="M13 103h10l7 11H13z" fill="var(--slate-soft)" strokeWidth="1.2" />
          <path d="M-44 130H46v5h-90z" fill="var(--ink)" />
          {[-26, 28].map((x) => (
            <g key={x} transform={`translate(${x} 137)`}>
              <g className="scene-wheel">
                <circle r="8" fill="var(--panel)" strokeWidth="3" />
                <path d="M-4 0h8M0-4v8" strokeWidth="1.4" />
              </g>
            </g>
          ))}
        </g>
      </g>
      <g className="scene-goods" style={{ opacity: coin ? 1 : 0, transform: `translateY(${coin ? 0 : 6}px)` }}>
        <circle cx="-18" cy="101" r="11" fill="var(--green)" stroke="var(--ink)" strokeWidth="1.6" />
        <text x="-18" y="105.5" textAnchor="middle" fontSize="13" fontWeight="600" fill="#fff" fontFamily="Inter, sans-serif">₹</text>
      </g>
    </g>
  </g>
);

/** Manufacturer, godown, shop and bank on one road, with the two vehicles that run between them. */
export const OrderScene: React.FC<Props> = ({ truck, van, travel, moving, goods, money, shutterOpen }) => (
  <svg viewBox="0 24 640 144" className="block w-full h-auto" aria-hidden="true">
    <g fill="var(--panel)" stroke="var(--ink)" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round">
      {/* Manufacturer: saw-tooth roof and a chimney */}
      <path d="M100 40h13v40h-13z" />
      <path d="M100 47h13" strokeWidth="1.2" />
      <path d="M14 80V56l38 24V56l38 24V56l38 24z" fill="var(--slate-soft)" />
      <path d="M14 80h114v50H14z" />
      <path d="M24 98h28v32H24z" fill="var(--ink)" />
      <path d="M64 92h14v13H64zM85 92h14v13H85zM106 92h14v13h-14z" fill="var(--accent)" strokeWidth="1.2" />

      {/* Godown: corrugated roof and a roller shutter */}
      <path d="M176 66h126v64H176z" />
      <path d="M166 66 239 34l73 32z" fill="var(--slate-soft)" />
      <path d="M196 60l14-13M216 62l18-22M239 62V38M262 62l-18-22M282 60l-14-13" strokeWidth="1" opacity=".45" />
      <path d="M208 82h62v48h-62z" fill="var(--ink)" />
      <g className="scene-shutter" style={{ transform: `scaleY(${shutterOpen ? 0.12 : 1})` }}>
        <path d="M208 82h62v48h-62z" fill="var(--panel)" />
        <path d="M208 90h62M208 98h62M208 106h62M208 114h62M208 122h62" strokeWidth="1" opacity=".5" />
      </g>
      <path d="M279 84h15v11h-15zM184 84h15v11h-15z" strokeWidth="1.2" />

      {/* Retail shop: striped awning, jars on the counter */}
      <path d="M365 70h98v60h-98z" />
      <path d="M373 50h82v14h-82z" fill="var(--ink)" />
      <path d="M373 106h52v24h-52z" />
      <path d="M433 88h22v42h-22z" fill="var(--slate-soft)" />
      <path d="M379 94h9v12h-9z" fill="var(--accent)" strokeWidth="1.2" />
      <path d="M393 92h9v14h-9z" fill="var(--green)" strokeWidth="1.2" />
      <path d="M407 95h9v11h-9z" fill="var(--slate)" strokeWidth="1.2" />
      {Array.from({ length: 8 }, (_, i) => (
        <path key={i} d={`M${358 + i * 14} 64h14v15a7 7 0 0 1-14 0z`} fill={i % 2 ? 'var(--panel)' : 'var(--accent)'} strokeWidth="1.3" />
      ))}

      {/* Bank */}
      <path d="M522 64 570 36l48 28z" />
      <circle cx="570" cy="53" r="5" fill="var(--accent)" strokeWidth="1.2" />
      <path d="M528 64h84v9h-84zM524 122h92v8h-92z" />
      {[535, 555, 575, 595].map((x) => (
        <path key={x} d={`M${x} 73h10v49h-10z`} />
      ))}
    </g>

    <Cartons x={131} y={117} show={goods === 'factory'} />
    <Cartons x={225} y={117} show={goods === 'godown'} />
    <Cartons x={474} y={117} show={goods === 'shop'} />

    {/* Pavement and road */}
    <path d="M0 130.5h640" stroke="var(--ink)" strokeWidth="1.6" />
    <path d="M0 162h640" stroke="var(--ink-faint)" strokeWidth="1.6" strokeDasharray="14 12" />

    <Vehicle at={STOPS[truck]} travel={travel} moving={moving === 'truck'} cab="var(--slate)" loaded={goods === 'truck'} />
    <Vehicle at={STOPS[van]} travel={travel} moving={moving === 'van'} cab="var(--accent)" loaded={goods === 'van'} coin={money} />
  </svg>
);
