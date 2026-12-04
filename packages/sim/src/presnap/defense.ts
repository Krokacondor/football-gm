import type { Rng } from '@fgm/core';
import type { Coach } from '@fgm/people';
import type { Actor } from '../actors.js';
import type { GamePlan } from '../books/gameplan.js';
import type { OpponentReport } from '../books/opponent.js';
import { defenseTaste, tasteScore } from '../books/taste.js';
import { clamp } from '../checks.js';
import type { DefenseCall, FormationFamily, Front, Library, Personnel } from '../playbook/schema.js';
import type { Situation } from '../playbook/situations.js';
import { effective } from '../ratings.js';
import type { Motion } from './motion.js';

export type AlertKind = 'run' | 'pass' | 'screen';
/** This game's offensive calls by formation id: what the defense has seen so far. */
export type Tendency = Record<string, { run: number; pass: number; screen: number }>;
/** The defense's pre-snap changes: a check to another call, a film-study alert, a safety rotation for motion. */
export interface DefensePreSnap { check: { from: string; to: string } | null; alert: { player: string; kind: AlertKind } | null; rotation: DefenseCall['rotate'] | null }

/** Who makes the defensive calls: the most aware linebacker, else the most aware safety. */
export function signalCaller(defenders: Actor[], front: Front): Actor {
  const role = (a: Actor) => front.slots.find(s => s.slot === a.slot)?.role, aw = (a: Actor) => effective(a, 'awareness', { tags: [] });
  const best = (r: string) => defenders.filter(a => role(a) === r).sort((a, b) => aw(b) - aw(a))[0];
  return best('LB') ?? best('S') ?? defenders[0];
}

const HEAVY = new Set<Personnel>(['13', '21', '22', '23'] as Personnel[]);
const MAN = new Set(['c0', 'c1', 'c2man']);
export interface DefensiveLook { family: FormationFamily; personnel: Personnel; box: number; boxBlockers: number; call: DefenseCall; motion: Motion | null; sit: Situation }

/** Whether the signal caller sees a reason to change the call (first match wins): a heavy look against a call not built for the run; man coverage against bunched or spread receivers, or an across motion. */
export function defensiveCheckRule(l: DefensiveLook): 'toRun' | 'toZone' | null {
  if ((HEAVY.has(l.personnel) || l.boxBlockers >= l.box + 1) && !(l.call.stops ?? []).includes('run')) return 'toRun';
  if (MAN.has(l.call.shell) && (l.family === 'trips' || l.family === 'bunch' || l.family === 'empty' || l.motion?.kind === 'across')) return 'toZone';
  return null;
}

/** The call he checks to: from this week's plan and the same front (the players on the field), preferring the situation's calls, weighted by the coordinator's taste. */
export function defensiveCheck(rng: Rng, rule: 'toRun' | 'toZone', from: DefenseCall, plan: GamePlan, lib: Library, dc: Coach, sit: Situation): DefenseCall | null {
  const by = new Map(lib.defense.map(d => [d.id, d]));
  const wanted = (d: DefenseCall) => (rule === 'toRun' ? (d.stops ?? []).includes('run') : d.tags.includes('zone') && !d.tags.includes('man'));
  const pool = plan.playIds.map(id => by.get(id)!).filter(d => d && d.id !== from.id && d.frontId === from.frontId && wanted(d));
  const fit = pool.filter(d => d.fits?.includes(sit.def)), cands = fit.length ? fit : pool;
  if (!cands.length) return null;
  const taste = defenseTaste(dc), w = cands.map(d => Math.exp(tasteScore(d, taste, lib))), tot = w.reduce((a, b) => a + b, 0);
  let r = rng.next() * tot;
  for (let k = 0; k < cands.length; k++) { r -= w[k]; if (r <= 0) return cands[k]; }
  return cands[cands.length - 1];
}

/** How freely the signal caller may change the call: the coordinator's flexibility and the caller's awareness (scaled 0.75: checks stay under 15% of snaps). */
export const defenseFreedom = (dc: Coach, caller: Actor): number =>
  clamp((0.75 * (0.4 * dc.personality.flexibility + 0.6 * effective(caller, 'awareness', { tags: [] }))) / 100, 0.05, 0.9);

/**
 * A film-study alert: the caller's sense of what this formation does (this game's calls blended with the game-planning report at weight
 * n/(n+6), blurred by his play recognition and the coordinator's game planning). He calls it out when one kind looks likely enough.
 */
export function alertFor(rng: Rng, caller: Actor, dc: Coach, formationId: string, tendency: Tendency, report: OpponentReport | null, sit: Situation): AlertKind | null {
  void sit;
  const pr = effective(caller, 'playRecognition', { tags: [] }), passRate = report?.offense.passRate ?? 0.55, screenRate = report?.offense.screenRate ?? 0.08;
  const prior: Record<AlertKind, number> = { run: 1 - passRate, pass: Math.max(0, passRate - screenRate), screen: screenRate };
  const t = tendency[formationId] ?? { run: 0, pass: 0, screen: 0 }, n = t.run + t.pass + t.screen;
  const sd = 0.15 * (1 - pr / 100) * (1 - dc.ratings.gamePlanning / 200), bar = 0.75 - (0.15 * (pr - 50)) / 50;
  let best: AlertKind | null = null, top = -Infinity;
  for (const k of ['run', 'pass', 'screen'] as const) {
    const share = (t[k] + 6 * prior[k]) / (n + 6) + rng.normal(0, sd);
    if (share > top) { top = share; best = k; }
  }
  return top >= bar ? best : null;
}

/** Safeties spin toward an across motion in single-high (cover 3; the only shell with a rotation): strong if the motion moved the strength. */
export function rotationFor(call: DefenseCall, motion: Motion | null, strengthMoved = false): DefenseCall['rotate'] | null {
  if (!motion || motion.kind !== 'across' || call.shell !== 'c3' || call.rotate) return null;
  return strengthMoved ? 'strong' : 'weak';
}
