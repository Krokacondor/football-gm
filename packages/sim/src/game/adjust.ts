import type { Rng } from '@fgm/core';
import type { Coach, Team } from '@fgm/people';
import { ovr } from '../actors.js';
import type { CallExtras, DefenseExtras } from '../books/call.js';
import type { DefenseCall, OffensePlay } from '../playbook/schema.js';
import type { Side } from './state.js';

/** One scrimmage play as the coaches saw it. `losers`: offensive line slots that lost a pass-block rep. */
export interface Obs { offense: Side; play: OffensePlay; call: DefenseCall; gain: number; success: boolean; sack: boolean; completion: boolean; passYards: number; losers: string[] }
export type HypothesisKind = 'olLosing' | 'runStalled' | 'passStalled' | 'sittingShort' | 'blitzHurting' | 'runGashed' | 'beatenDeep' | 'pressureWorks' | 'manBeaten' | 'quickGame';
export interface Hypothesis { kind: HypothesisKind; unit: 'offense' | 'defense'; side: Side; slot?: string; note: string; weight: number }

const OL = ['LT', 'LG', 'C', 'RG', 'RT'];
type Metric = { value: number; sample: number; scale: number; holds: (v: number) => boolean; by: (v: number) => number; note: string };
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const rate = (xs: boolean[]) => avg(xs.map(Number));

/** What each hypothesis measures, from the coach's side of the ball (scales: 3 yd for averages, 0.25 for rates, 1.5 for counts). */
function metrics(obs: Obs[], side: Side, unit: 'offense' | 'defense'): { kind: HypothesisKind; slot?: string; m: Metric }[] {
  const mine = obs.filter(o => (unit === 'offense' ? o.offense === side : o.offense !== side));
  const runs = mine.filter(o => o.play.kind === 'run'), passes = mine.filter(o => o.play.kind === 'pass'), quick = passes.filter(o => o.play.family === 'quick');
  const pressure = mine.filter(o => o.call.family === 'pressure'), man = passes.filter(o => o.call.tags.includes('man')), excess = lineExcess(obs, side);
  const lo = (t: number) => (v: number) => v < t, hi = (t: number) => (v: number) => v >= t, under = (t: number, s: number) => (v: number) => (t - v) / s, over = (t: number, s: number) => (v: number) => (v - t) / s;
  if (unit === 'offense') return [
    ...OL.map(slot => ({ kind: 'olLosing' as const, slot, m: { value: excess[slot], sample: passes.length, scale: 1.5, holds: hi(3), by: over(3, 1.5), note: `${slot} is losing in pass protection` } })),
    { kind: 'runStalled', m: { value: avg(runs.map(o => o.gain)), sample: runs.length, scale: 3, holds: lo(3), by: under(3, 3), note: 'the run game is stalled' } },
    { kind: 'passStalled', m: { value: rate(passes.map(o => o.success)), sample: passes.length, scale: 0.25, holds: lo(0.3), by: under(0.3, 0.25), note: 'the passing game is stalled' } },
    { kind: 'sittingShort', m: { value: rate(quick.map(o => o.success)), sample: quick.length, scale: 0.25, holds: lo(0.35), by: under(0.35, 0.25), note: 'they are sitting on the short throws' } },
    { kind: 'blitzHurting', m: { value: pressure.filter(o => o.sack).length, sample: pressure.length, scale: 1.5, holds: hi(2), by: over(2, 1.5), note: 'the blitz is getting home' } },
  ];
  return [
    { kind: 'runGashed', m: { value: avg(runs.map(o => o.gain)), sample: runs.length, scale: 3, holds: hi(5.5), by: over(5.5, 3), note: 'their run game is gashing us' } },
    { kind: 'beatenDeep', m: { value: passes.filter(o => o.completion && o.passYards >= 20).length, sample: passes.length, scale: 1.5, holds: hi(2), by: over(2, 1.5), note: 'we are getting beaten deep' } },
    { kind: 'pressureWorks', m: { value: pressure.filter(o => o.sack).length, sample: pressure.length, scale: 1.5, holds: hi(2), by: over(2, 1.5), note: 'our pressure is getting home' } },
    { kind: 'manBeaten', m: { value: rate(man.map(o => o.success)), sample: man.length, scale: 0.25, holds: hi(0.6), by: over(0.6, 0.25), note: 'our man coverage is getting beaten' } },
    { kind: 'quickGame', m: { value: rate(quick.map(o => o.success)), sample: quick.length, scale: 0.25, holds: hi(0.6), by: over(0.6, 0.25), note: 'their quick game is working' } },
  ];
}

const key = (h: { kind: string; slot?: string }) => `${h.kind}:${h.slot ?? ''}`;

/** Pass-block reps each slot lost beyond the line's average (every line loses reps; one man losing more is the signal). */
export function lineExcess(obs: Obs[], side: Side): Record<string, number> {
  const mine = obs.filter(o => o.offense === side), lost = Object.fromEntries(OL.map(s => [s, mine.filter(o => o.losers.includes(s)).length]));
  const mean = OL.reduce((a, s) => a + lost[s], 0) / OL.length;
  return Object.fromEntries(OL.map(s => [s, lost[s] - mean]));
}

/**
 * A coordinator reviews what he saw (spec §11.4): each measure is perceived with noise that shrinks with his adjustments rating, and
 * needs round(10 − adjustments/16) relevant plays before he trusts it. Between drives he adds at most one hypothesis (the clearest), at
 * half weight; at halftime up to 1 + adjustments/35 (max 3) at full weight, each approved by the head coach (0.55 + 0.45·flexibility),
 * and the half's earlier ones are raised to full weight. Between drives only a clear signal (half a scale past the line) is acted on,
 * and a hypothesis is dropped only when the perceived measure is a full scale on the wrong side, so noise doesn't flip it back and forth.
 */
export function adjust(rng: Rng, obs: Obs[], o: { side: Side; unit: 'offense' | 'defense'; coach: Coach; hc: Coach; window: 'drive' | 'half'; active: Hypothesis[] }):
  { active: Hypothesis[]; added: Hypothesis[]; dropped: Hypothesis[]; vetoed: Hypothesis[] } {
  const adj = o.coach.ratings.adjustments, minSample = Math.round(10 - adj / 16), noise = 1 - adj / 100;
  const seen = metrics(obs, o.side, o.unit).map(x => ({ ...x, perceived: x.m.value + rng.normal(0, noise * x.m.scale) }));
  const byKey = new Map(seen.map(x => [key(x), x]));
  const dropped: Hypothesis[] = [], kept: Hypothesis[] = [];
  for (const h of o.active) {
    const x = byKey.get(key(h));
    if (x && x.m.sample >= minSample && x.m.by(x.perceived) <= -1) dropped.push(h);
    else kept.push(o.window === 'half' ? { ...h, weight: 1 } : h);
  }
  const have = new Set(o.active.map(key));
  const cands = seen.filter(x => !have.has(key(x)) && x.m.sample >= minSample && x.m.holds(x.perceived) && (o.window === 'half' || x.m.by(x.perceived) >= 0.5)).sort((a, b) => b.m.by(b.perceived) - a.m.by(a.perceived));
  const room = o.window === 'drive' ? 1 : Math.min(3, 1 + Math.floor(adj / 35)), added: Hypothesis[] = [], vetoed: Hypothesis[] = [];
  const approve = 0.55 + (0.45 * o.hc.personality.flexibility) / 100;
  for (const x of cands.slice(0, room)) {
    const h: Hypothesis = { kind: x.kind, unit: o.unit, side: o.side, ...(x.slot ? { slot: x.slot } : {}), note: x.m.note, weight: o.window === 'drive' ? 0.5 : 1 };
    if (o.window === 'half' && !rng.chance(approve)) vetoed.push(h); else added.push(h);
  }
  return { active: [...kept, ...added], added, dropped, vetoed };
}

/** What the active hypotheses do to the calls, each scaled by its weight. */
export function extrasFor(active: Hypothesis[]): { offense: CallExtras; defense: DefenseExtras } {
  const off: Required<CallExtras> = { alwaysShift: 0, familyBias: {} }, def: Required<DefenseExtras> = { blitzShift: 0, manShift: 0, stopsBias: {} };
  const fam = (w: number, b: Record<string, number>) => { for (const [k, v] of Object.entries(b)) off.familyBias[k as keyof typeof off.familyBias] = (off.familyBias[k as keyof typeof off.familyBias] ?? 0) + w * v; };
  const stop = (w: number, b: Record<string, number>) => { for (const [k, v] of Object.entries(b)) def.stopsBias[k as keyof typeof def.stopsBias] = (def.stopsBias[k as keyof typeof def.stopsBias] ?? 0) + w * v; };
  for (const h of active) {
    const w = h.weight;
    switch (h.kind) {
      case 'olLosing': fam(w, { max: 0.6, quick: 0.4, vertical: -0.4 }); break;
      case 'runStalled': off.alwaysShift += 6 * w; break;
      case 'passStalled': off.alwaysShift -= 6 * w; break;
      case 'sittingShort': fam(w, { vertical: 0.5, playAction: 0.3 }); break;
      case 'blitzHurting': fam(w, { screen: 0.5, quick: 0.4 }); break;
      case 'runGashed': stop(w, { run: 0.6 }); break;
      case 'beatenDeep': stop(w, { deep: 0.6 }); def.blitzShift -= 0.05 * w; break;
      case 'pressureWorks': def.blitzShift += 0.08 * w; break;
      case 'manBeaten': def.manShift -= 0.2 * w; break;
      case 'quickGame': stop(w, { quick: 0.5 }); break;
    }
  }
  return { offense: off, defense: def };
}

/** Add two sets of offensive tilts (weather plus adjustments). */
export function addExtras(a: CallExtras, b: CallExtras): CallExtras {
  const familyBias: NonNullable<CallExtras['familyBias']> = { ...(a.familyBias ?? {}) };
  for (const [k, v] of Object.entries(b.familyBias ?? {})) familyBias[k as keyof typeof familyBias] = (familyBias[k as keyof typeof familyBias] ?? 0) + (v ?? 0);
  return { alwaysShift: (a.alwaysShift ?? 0) + (b.alwaysShift ?? 0), familyBias };
}

const SLOT_POS = { LT: 'OT', RT: 'OT', LG: 'OG', RG: 'OG', C: 'C' } as const;
/** Halftime benching: the offensive lineman who lost 5+ more pass sets than his line's average in the half sits, when the next available player on his list is within 4 overall. */
export function benchFor(obs: Obs[], team: Team, side: Side, unavailable: ReadonlySet<string>): string | null {
  const by = new Map(team.players.map(p => [p.id, p])), d = team.depth.offense, excess = lineExcess(obs, side);
  for (const slot of [...OL].sort((a, b) => excess[b] - excess[a])) {
    if (excess[slot] < 5) continue;
    const list = d[slot as keyof typeof d].filter(id => !unavailable.has(id) && by.has(id)), starter = list[0], next = list[1];
    if (!starter || !next) continue;
    const pos = SLOT_POS[slot as keyof typeof SLOT_POS];
    if (ovr(by.get(next)!, pos) >= ovr(by.get(starter)!, pos) - 4) return starter;
  }
  return null;
}
