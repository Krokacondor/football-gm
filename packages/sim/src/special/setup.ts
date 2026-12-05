import { RULES } from '../game/rules.js';
import type { SpecialPlay } from './library.js';

/** Local coordinates for a kick: kicking team attacks +x from x = 0 at its yard line losX; the receiving goal line is x = 100 − losX. */
export interface Spot { slot: string; x: number; y: number }

/** Kickoff (modern alignment): kicker 7 yd behind the ball; coverage set at the receiving 40; receivers' front at their 35, back at their 30, returners in the landing zone. */
export function kickoffAlignment(losX: number, play: SpecialPlay, ret: SpecialPlay): { kicking: Spot[]; receiving: Spot[] } {
  const cover = coverX(losX), goal = 100 - losX, declaredOnside = play.kick?.kind === 'onside' && ret.scheme === 'hands';
  const ys = [-24, -18.5, -13, -8, -3.5, 3.5, 8, 13, 18.5, 24];
  // A declared onside kick: the kicking team lines up at the ball and the hands team 10 yards away. Otherwise the modern set alignment.
  const kickX = declaredOnside ? -0.5 : cover;
  const kicking: Spot[] = [{ slot: 'K', x: -7, y: 0 }, ...ys.map((y, i) => ({ slot: i < 5 ? `L${5 - i}` : `R${i - 4}`, x: kickX, y }))];
  const front = declaredOnside ? 10 : goal - 35, back = declaredOnside ? 16 : goal - 30, kr = declaredOnside ? 26 : goal - 3;
  const receiving: Spot[] = [
    ...[-20, -10, 0, 10, 20].map((y, i) => ({ slot: `F${i + 1}`, x: front, y })),
    ...[-15, -5, 5, 15].map((y, i) => ({ slot: `B${i + 1}`, x: back, y })),
    { slot: 'KR', x: kr, y: -2 }, { slot: 'KR2', x: kr, y: 6 },
  ];
  return { kicking, receiving };
}
/** Where the kickoff coverage sets, in local x. */
export const coverX = (losX: number) => (100 - RULES.coverageSetAt) - losX;

/** Punt formation: a spread shield (LS, W1–W4 on the line, wings W5–W6), personal protector, gunners split wide, punter 15 deep
 *  (less when backed up: never past the end line). Return team: two jammers per gunner, six up front, the returner deep. */
export function puntAlignment(losX: number, ret: SpecialPlay): { kicking: Spot[]; receiving: Spot[] } {
  const goal = 100 - losX, depth = Math.min(RULES.snapDepthPunt, losX + 9);
  const kicking: Spot[] = [
    { slot: 'LS', x: -0.5, y: 0 }, { slot: 'W1', x: -0.6, y: -1.8 }, { slot: 'W2', x: -0.6, y: 1.8 }, { slot: 'W3', x: -0.6, y: -3.6 }, { slot: 'W4', x: -0.6, y: 3.6 },
    { slot: 'W5', x: -1.8, y: -5.2 }, { slot: 'W6', x: -1.8, y: 5.2 }, { slot: 'G1', x: -0.6, y: -20 }, { slot: 'G2', x: -0.6, y: 20 },
    { slot: 'PP', x: -Math.min(6, depth - 4), y: 0.5 }, { slot: 'P', x: -depth, y: 0 },
  ];
  const rush = ret.scheme === 'block';
  const receiving: Spot[] = [
    // On a block the inside jammers come off the gunners and rush the edges: eight rushers, gunners single-jammed.
    { slot: 'J1', x: 1.2, y: -21.2 }, { slot: 'J2', x: rush ? 0.9 : 1.2, y: rush ? -7.5 : -18.8 }, { slot: 'J3', x: rush ? 0.9 : 1.2, y: rush ? 7.5 : 18.8 }, { slot: 'J4', x: 1.2, y: 21.2 },
    ...[-6, -3.5, -1, 1, 3.5, 6].map((y, i) => ({ slot: `R${i + 1}`, x: rush ? 0.9 : 1.2, y })),
    { slot: 'PR', x: Math.max(8, Math.min(44, goal - 8)), y: 0 },
  ];
  return { kicking, receiving };
}

/** Field goal / extra point: LS over the ball, six linemen and two wings, the holder 7 deep, the kicker behind and to his left.
 *  Block unit: seven on the line, two edge rushers (both on one side for a left/right edge block), two back. */
export function fgAlignment(ret: SpecialPlay): { kicking: Spot[]; receiving: Spot[] } {
  const H = RULES.fgHoldDepth;
  const kicking: Spot[] = [
    { slot: 'LS', x: -0.5, y: 0 }, ...[-1.4, 1.4, -2.8, 2.8, -4.2, 4.2].map((y, i) => ({ slot: `L${i + 1}`, x: -0.6, y })),
    { slot: 'L7', x: -1.3, y: -5.6 }, { slot: 'L8', x: -1.3, y: 5.6 }, { slot: 'H', x: -H, y: 0 }, { slot: 'K', x: -H - 2.4, y: -1.8 },
  ];
  const edge = ret.scheme === 'left' ? [-7.6, -9.6] : ret.scheme === 'right' ? [7.6, 9.6] : [-7.6, 7.6];
  const receiving: Spot[] = [
    ...[-6, -4, -2, 0, 2, 4, 6].map((y, i) => ({ slot: `B${i + 1}`, x: 0.9, y })),
    { slot: 'B8', x: 1.2, y: edge[0] }, { slot: 'B9', x: 1.2, y: edge[1] }, { slot: 'B10', x: 6, y: -3 }, { slot: 'B11', x: 6, y: 3 },
  ];
  return { kicking, receiving };
}
