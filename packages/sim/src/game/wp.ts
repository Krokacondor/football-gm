import { other, type GameState, type Side } from './state.js';
import { RULES } from './rules.js';

/** Expected points for the team with the ball (spec §9): 1st & 10 EP = −1.2 + 0.068 × spot, less 0.35 per down after the first and 0.03 per yard to go beyond 10. */
export function expectedPoints(spot: number, down: number, distance: number): number {
  return -1.2 + 0.068 * spot - 0.35 * (down - 1) - 0.03 * Math.max(0, distance - 10);
}

const phi = (z: number) => 0.5 * (1 + erf(z / Math.SQRT2));
function erf(x: number): number { const t = 1 / (1 + 0.3275911 * Math.abs(x)), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; }

/** Expected points of the coming possession for the team that has (or is about to have) the ball, by phase. */
function phaseEP(s: GameState): number {
  if (s.phase === 'try') return 0.95;
  if (s.phase === 'kickoff' || s.phase === 'freeKick') return -expectedPoints(25, 1, 10);   // the kicking team holds possession; the receivers start near their 25
  return expectedPoints(s.spot, s.down, s.distance);
}

/** Stern's model: Φ((margin + EP) / (13.45 √(t + 0.003))), t = fraction of regulation left; late timeouts are worth 0.25 points each. */
export function winProbability(s: GameState, side: Side): number {
  const opp = other(side), margin = s.score[side] - s.score[opp];
  if (s.phase === 'end') return margin > 0 ? 1 : margin < 0 ? 0 : 0.5;
  const reg = 4 * RULES.quarterSeconds, t = s.quarter >= 5 ? s.clock / reg : ((4 - s.quarter) * RULES.quarterSeconds + s.clock) / reg;
  const ep = (s.possession === side ? 1 : -1) * phaseEP(s);
  const to = t < 0.1 ? 0.25 * (s.timeouts[side] - s.timeouts[opp]) : 0;
  return phi((margin + ep + to) / (13.45 * Math.sqrt(t + 0.003)));
}
