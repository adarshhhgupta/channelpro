import { box, line, pane, type Paint, type Part, post, prism, type V } from '../road/models';

/** The shapes that only the dashboard's yard has. Vehicles, cartons, factory and shop come from the homepage's road. */

export const RACK = { width: 2.3, depth: 1.1, step: 0.88, levels: 4, across: 3 };
const { width, depth, step, levels } = RACK;
/** One shelf, and the posts in front. They are painted between the cartons, from the floor up. */
export const SHELF: Part[] = [box(0, 'slate', [0, 0, 0], [width, 0.09, depth])];
export const RACK_BACK: Part[] = [0, width - 0.09].map((x) => box(0, 'slate', [x, 0, 0], [x + 0.09, step * levels, 0.09]));
export const RACK_FRONT: Part[] = [0, width - 0.09].map((x) => box(0, 'slate', [x, 0, depth - 0.09], [x + 0.09, step * levels, depth]));

/** The board with the product's name, across the top. */
export const SIGN = { y: 3.62, tall: 0.5 };
export const RACK_SIGN: Part[] = [box(0, 'wall', [-0.08, SIGN.y - SIGN.tall / 2, depth - 0.02], [width + 0.08, SIGN.y + SIGN.tall / 2, depth + 0.05])];

/** The godown, cut open: its gable at the back and low walls at the sides. */
export const GODOWN = { x0: -7.3, x1: 7.3, z0: -7.6, z1: 1.2 };
export const GODOWN_BACK: Part[] = [
  prism(0, 'wall', [[GODOWN.x0, 0], [GODOWN.x1, 0], [GODOWN.x1, 4], [0, 5.7], [GODOWN.x0, 4]], GODOWN.z0, GODOWN.z0 + 0.2, [
    line([GODOWN.x0, 4, GODOWN.z0 + 0.2], [GODOWN.x1, 4, GODOWN.z0 + 0.2]),
    pane(GODOWN.z0 + 0.2, 'glass', -0.9, 4.3, 0.9, 5),
    line([0, 4.3, GODOWN.z0 + 0.2], [0, 5, GODOWN.z0 + 0.2]),
  ]),
];
export const GODOWN_SIDE = (x: number): Part[] => [box(0, 'wall', [x, 0, GODOWN.z0 + 0.2], [x + 0.2, 0.55, GODOWN.z1])];

export const GATE_POST: Part[] = [box(0, 'slate', [-0.16, 0, -0.3], [0.16, 1.15, 0.02])];

export const PLATFORM: Part[] = [box(0, 'roof', [0, 0, 0], [4.2, 0.35, 5.2])];

export const DESK: Part[] = [
  box(0, 'gold', [0.15, 0, 0.1], [0.3, 0.8, 1.4]),
  box(0, 'gold', [2.9, 0, 0.1], [3.05, 0.8, 1.4]),
  box(1, 'gold', [0, 0.8, 0], [3.2, 0.92, 1.5]),
];
/** A rubber stamp, standing on its foot. */
export const RUBBER_STAMP = (paint: Paint): Part[] => [post(0, paint, 0, 0, 0.2, 0, 0.16), post(1, 'gold', 0, 0, 0.08, 0.16, 0.42), post(2, 'gold', 0, 0, 0.13, 0.42, 0.62)];

export const CRATE = 1.05;
export const crate: Part[] = [
  box(0, 'gold', [0, 0, 0], [CRATE, 0.85, CRATE], [
    pane(CRATE, 'wall', 0.28, 0.24, 0.77, 0.62),
    line([0, 0.14, CRATE], [CRATE, 0.14, CRATE]),
    line([0, 0.71, CRATE], [CRATE, 0.71, CRATE]),
  ], [line([0, 0.14, 0], [0, 0.14, CRATE]), line([0, 0.71, 0], [0, 0.71, CRATE])]),
];

/** Money of the shops that is on its way to the bank. */
export const CASHBOX = { width: 0.95, depth: 0.62, tall: 0.66 };
export const cashbox: Part[] = [
  box(0, 'green', [0, 0, 0], [CASHBOX.width, 0.5, CASHBOX.depth], [pane(CASHBOX.depth, 'wall', 0.2, 0.09, 0.75, 0.43)]),
  box(1, 'green', [-0.04, 0.5, -0.04], [CASHBOX.width + 0.04, CASHBOX.tall, CASHBOX.depth + 0.04]),
  box(2, 'gold', [0.33, CASHBOX.tall, 0.24], [0.62, CASHBOX.tall + 0.08, 0.38]),
];

/** An order slip lying flat, with a few written lines. */
export const SLIP = { width: 0.95, depth: 1.2 };
export const slip: Part[] = [box(0, 'wall', [0, 0, 0], [SLIP.width, 0.03, SLIP.depth])];
/** What the rubber stamp leaves on it. */
export const STAMP_MARK: V[] = [[0.2, 0.04, 0.62], [0.74, 0.04, 0.5], [0.8, 0.04, 0.82], [0.26, 0.04, 0.94]];
export const SLIP_LINES: V[][] = [0.55, 0.72, 0.89, 1.06].map((z, i) => [[0.12, 0.035, z], [SLIP.width - (i === 3 ? 0.4 : 0.12), 0.035, z]]);
