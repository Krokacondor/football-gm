import { RULES } from '../game/rules.js';
import type { SpecialPlay } from './library.js';

/** Local coordinates for a kick: kicking team attacks +x from x = 0 at its yard line losX; the receiving goal line is x = 100 − losX. */
export interface Spot { slot: string; x: number; y: number }

/** Kickoff (modern alignment): kicker 7 yd behind the ball; coverage set at the receiving 40; receivers' front at their 35, back at their 30, returners in the landing zone. */
export function kickoffAlignment(losX: number, play: SpecialPlay, ret: SpecialPlay): { kicking: Spot[]; receiving: Spot[] } {
  const cover = coverX(losX), goal = 100 - losX, declaredOnside = play.kick?.kind === 'onside' && ret.scheme === 'hands';
  const ys = [-24, -18.5, -13, -8, -3.5, 3.5, 8, 13, 18.5, 24];
  // A declared onside kick: the kicking team lines up at the ball and the hands team 10 yards away. Otherwise the modern set alignment.
  const kickX = declaredOnside ? -5 : cover;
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
