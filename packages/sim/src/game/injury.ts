import type { Rng } from '@fgm/core';
import type { Actor } from '../actors.js';
import { clamp } from '../checks.js';
import type { PlayResult } from '../play.js';
import { effective, type RatingCtx } from '../ratings.js';
import { RULES } from './rules.js';
import { runoff, type GameState, type Side } from './state.js';

export type Severity = { kind: 'plays'; plays: number } | { kind: 'game' } | { kind: 'weeks'; weeks: number } | { kind: 'season' };
export interface Injury { playerId: string; side: Side; name: string; part: string; severity: Severity; playIndex: number }

/** Preseason games: starters play little and hitting is lighter, so injuries are rarer (owner decision 4). */
export const PRESEASON_INJURY = 0.4;

/**
 * Who was exposed on a play and how hard: the ball carrier brought down (tackle, sack, out of bounds) 1.0, the tacklers 0.6, players in
 * a blocking engagement 0.25, everyone else on the field 0.08. Kicks follow the same rules, the returner being the carrier.
 */
export function exposures(r: PlayResult): { actor: Actor; weight: number }[] {
  const w = new Map<string, number>(), put = (id: string, x: number) => w.set(id, Math.max(w.get(id) ?? 0, x));
  for (const a of r.actors) put(a.id, 0.08);
  for (const c of r.checks) {
    if (c.kind === 'passBlock' || c.kind === 'runBlock' || c.kind === 'shed') for (const id of c.actors) put(id, 0.25);
    if (c.kind === 'tackle' && c.outcome !== 'missed tackle') put(c.actors[0], 0.6);
  }
  const o = r.outcome, hit = o.end === 'tackle' || o.end === 'sack' || o.end === 'outOfBounds';
  const carrier = o.ballCarrier ? r.actors.find(a => a.playerId === o.ballCarrier) : undefined;
  if (carrier && hit) put(carrier.id, 1);
  return r.actors.map(actor => ({ actor, weight: w.get(actor.id)! }));
}

/** The chance a play injures this player: exposure, durability, fatigue, and a lighter preseason. */
export function injuryChance(a: Actor, weight: number, ctx: RatingCtx, o: { preseason?: boolean } = {}): number {
  const frail = clamp((100 - effective(a, 'durability', ctx)) / 35, 0.3, 2.5);
  return 0.0035 * weight * frail * (1 + 0.5 * a.fatigue) * (o.preseason ? PRESEASON_INJURY : 1);
}

const pick = <T>(rng: Rng, xs: readonly T[]): T => xs[rng.int(0, xs.length - 1)];
/** How bad: 40% a few plays, 25% the rest of the game, 30% one to six weeks, 5% the season. Nothing ends a career. */
export function rollSeverity(rng: Rng): { severity: Severity; part: string } {
  const u = rng.next();
  if (u < 0.4) return { severity: { kind: 'plays', plays: rng.int(2, 8) }, part: pick(rng, ['ankle', 'hand', 'shoulder', 'cramps']) };
  if (u < 0.65) return { severity: { kind: 'game' }, part: pick(rng, ['ankle', 'hamstring', 'shoulder', 'knee', 'concussion']) };
  if (u < 0.95) { const v = rng.next(); return { severity: { kind: 'weeks', weeks: 1 + Math.floor(v * v * 6) }, part: pick(rng, ['ankle sprain', 'hamstring', 'knee sprain', 'shoulder', 'concussion', 'ribs']) }; }
  return { severity: { kind: 'season' }, part: pick(rng, ['torn ACL', 'broken leg', 'Achilles']) };
}

export const severityText = (s: Severity): string =>
  s.kind === 'plays' ? 'questionable to return' : s.kind === 'game' ? 'out for the game' : s.kind === 'weeks' ? `expected out ${s.weeks} week${s.weeks === 1 ? '' : 's'}` : 'out for the season';

/**
 * The clock after an injury (NFL Rule 4-5, Articles 3–4 and Notes 1–9). Before the two-minute warning it runs as if nothing happened.
 * After it, unless the down is exempt (change of possession, touchdown, safety, successful field goal, free kick, try, or the injury
 * came from an opponent's foul): the injured team is charged a timeout if it has one; otherwise an excess timeout. An excess timeout
 * against the offense with the clock running costs 10 seconds if the defense wants them (it does unless it trails); never against
 * the defense. The second and later excess timeouts in a half also cost 5 yards from the succeeding spot. With injuries to both teams
 * (Note 5) neither yardage nor runoff applies; a foul on the down (Note 6) prevents the runoff.
 */
export function injuryTimeout(s: GameState, injured: Side, o: { exempt: boolean; excessUsed: number; bothTeams?: boolean; foul?: boolean; warningNow?: boolean }):
  { state: GameState; charged: 'none' | 'timeout' | 'excess'; runoff: number; penaltyYards: number } {
  const none = { state: s, charged: 'none' as const, runoff: 0, penaltyYards: 0 };
  const afterWarning = (s.quarter === 2 || s.quarter >= 4) && s.clock <= RULES.twoMinute && !o.warningNow;
  if (!afterWarning || o.exempt || s.phase !== 'scrimmage') return none;
  if (s.timeouts[injured] > 0) return { state: { ...s, running: false, timeouts: { ...s.timeouts, [injured]: s.timeouts[injured] - 1 } }, charged: 'timeout', runoff: 0, penaltyYards: 0 };
  const offense = injured === s.possession, other: Side = injured === 'home' ? 'away' : 'home';
  const otherLeads = s.score[other] > s.score[injured], otherTrails = s.score[other] < s.score[injured];
  let state: GameState = { ...s, running: false }, run = 0, yards = 0;
  if (offense && s.running && !otherTrails && !o.bothTeams && !o.foul) { run = 10; state = { ...runoff(state, 10).state, running: state.clock > 10 }; }
  else if (s.running && otherLeads) state = { ...state, running: true };   // the opponent has the clock start on the ready signal
  if (o.excessUsed >= 1 && !o.bothTeams) {
    if (offense) { const moved = Math.min(5, Math.floor(state.spot / 2)); yards = moved; state = { ...state, spot: state.spot - moved, distance: state.distance + moved }; }
    else {
      const moved = Math.min(5, Math.floor((100 - state.spot) / 2)); yards = moved;
      const distance = state.distance - moved;
      state = { ...state, spot: state.spot + moved, ...(distance <= 0 ? { down: 1 as const, distance: Math.min(10, 100 - state.spot - moved) } : { distance }) };
    }
  }
  return { state, charged: 'excess', runoff: run, penaltyYards: yards };
}
