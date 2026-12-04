import { createRng, type Rng } from '@fgm/core';
import type { Coach, Team } from '@fgm/people';
import { frontOf } from '../playbook/core.js';
import type { DefenseCall, Library, OffensePlay } from '../playbook/schema.js';
import { DEF_SITUATIONS, OFF_SITUATIONS, personnelAnswer } from '../playbook/situations.js';
import { rosterFit, type RosterFit } from './fit.js';
import type { Playbook } from './playbook.js';
import type { OpponentReport, UsageSummary } from './opponent.js';
export { isSuccess } from './opponent.js';
import { coachKey, defenseTaste, offenseTaste, tasteScore } from './taste.js';

/** The plays a coordinator will call this week; only these can be called in the game. */
export interface GamePlan { side: 'offense' | 'defense'; coachId: string; week: number; opponentId: string | null; playIds: string[]; notes: string[] }
export const PLAN_SIZE = { offense: [145, 155], defense: [70, 80] } as const;
export const PLAN_MIN = { offense: { perSituation: 5, goalLine: 3 }, defense: { perSituation: 4, perAnswer: 6 } } as const;

type Req = { name: string; ok: (id: string) => boolean; min: number };
export function planRequirements(side: 'offense' | 'defense', lib: Library): Req[] {
  if (side === 'offense') {
    const by = new Map(lib.offense.map(p => [p.id, p]));
    return [...OFF_SITUATIONS.map(s => ({ name: s, ok: (id: string) => by.get(id)?.fits?.includes(s) ?? false, min: PLAN_MIN.offense.perSituation })),
      { name: 'goalLine runs', ok: (id: string) => { const p = by.get(id); return !!p && p.kind === 'run' && (p.fits?.includes('goalLine') ?? false); }, min: PLAN_MIN.offense.goalLine }];
  }
  const by = new Map(lib.defense.map(d => [d.id, d]));
  return [...DEF_SITUATIONS.map(s => ({ name: s, ok: (id: string) => by.get(id)?.fits?.includes(s) ?? false, min: PLAN_MIN.defense.perSituation })),
    ...(['heavy', 'regular', 'light'] as const).map(a => ({ name: `answer ${a}`, ok: (id: string) => { const d = by.get(id); return !!d && personnelAnswer(frontOf(lib, d)).includes(a); }, min: PLAN_MIN.defense.perAnswer }))];
}

/** Keep `keep`, cover each requirement from `ranked` (only from `allowed`), then fill to `size`. */
function pick(ranked: string[], reqs: Req[], size: number, keep: string[]): string[] {
  const out: string[] = [], have = new Set<string>(), add = (id: string) => { if (!have.has(id)) { have.add(id); out.push(id); } };
  for (const id of keep) add(id);
  for (const r of reqs) for (const id of ranked) { if (out.filter(r.ok).length >= r.min) break; if (r.ok(id)) add(id); }
  for (const id of ranked) { if (out.length >= size) break; add(id); }
  return out;
}

const centered = (rate: number) => (rate - 0.5) * 1.5;
/** How much this week's opponent invites a play (positive) or argues against it. */
function matchup(play: OffensePlay | DefenseCall, s: OpponentReport): number {
  if ('formationId' in play) {
    const d = s.defense, rate: Record<string, number> = { man: d.manRate, zone: 1 - d.manRate, blitz: d.blitzRate * 2, press: d.manRate, c2: (1 - d.manRate) * 0.6, c3: (1 - d.manRate) * 0.6,
      c4: (1 - d.manRate) * 0.6, lightBox: d.lightBoxRate, heavyBox: 1 - d.lightBoxRate };
    return (play.beats ?? []).reduce((sum, b) => sum + centered(rate[b] ?? 0.5), 0);
  }
  const o = s.offense, rate: Record<string, number> = { run: 1 - o.passRate, quick: o.passRate * (1 - o.deepRate), deep: o.deepRate * 3, screen: o.screenRate * 5, playAction: (1 - o.passRate) * 0.8,
    shortYardage: 0.5 };
  return (play.stops ?? []).reduce((sum, t) => sum + centered(Math.min(1, rate[t] ?? 0.5)), 0);
}
export function rosterTerm(play: OffensePlay | DefenseCall, fit: RosterFit): number {
  if (!('formationId' in play)) return 0;
  let s = (fit.personnel[play.personnel ?? '11'] - 0.5) * 2;
  if (play.run?.carrier === 'QB') s += (fit.qbMobility - 0.5);
  if (play.run?.carrier === 'FB') s += (fit.fb - 0.5);
  if (play.kind === 'pass' && play.family !== 'screen') s += (fit.olPass - 0.5) * 0.5; else if (play.kind === 'run') s += (fit.olRun - 0.5) * 0.5;
  return s;
}
const results = (u: UsageSummary[string] | undefined) => (u && u.calls > 0 ? (u.successes / u.calls - 0.45) * Math.min(1, u.calls / 6) * 2 : 0);

/** What the staff believes about the opponent: the true tendencies plus noise that better staffs cut down. */
function perceive(s: OpponentReport, coach: Coach, rng: Rng): OpponentReport {
  const sd = 0.25 * (1 - (coach.ratings.adjustments + coach.ratings.playcalling) / 200), j = (v: number) => Math.max(0, Math.min(1, v + rng.normal(0, sd)));
  return { offense: { ...s.offense, passRate: j(s.offense.passRate), deepRate: j(s.offense.deepRate), screenRate: j(s.offense.screenRate) },
    defense: { blitzRate: j(s.defense.blitzRate), manRate: j(s.defense.manRate), lightBoxRate: j(s.defense.lightBoxRate) } };
}
const pct = (v: number) => `${Math.round(v * 100)}%`;
function notesFor(side: 'offense' | 'defense', s: OpponentReport | null): string[] {
  if (!s) return [];
  const n: { w: number; t: string }[] = [];
  if (side === 'offense') {
    const d = s.defense;
    n.push({ w: Math.abs(d.manRate - 0.45), t: d.manRate >= 0.45 ? `More man-beaters: they play man on about ${pct(d.manRate)} of snaps.` : `More zone-beaters: they play zone on about ${pct(1 - d.manRate)} of snaps.` });
    n.push({ w: Math.abs(d.blitzRate - 0.25), t: d.blitzRate >= 0.25 ? `Quick answers ready: they blitz on about ${pct(d.blitzRate)} of snaps.` : `Time to throw: they blitz on only ${pct(d.blitzRate)} of snaps.` });
    n.push({ w: Math.abs(d.lightBoxRate - 0.5), t: d.lightBoxRate >= 0.5 ? `Run into light boxes: they play light on ${pct(d.lightBoxRate)} of snaps.` : `Throw against loaded boxes: they stack the box on ${pct(1 - d.lightBoxRate)} of snaps.` });
  } else {
    const o = s.offense;
    n.push({ w: Math.abs(o.passRate - 0.58), t: o.passRate >= 0.58 ? `More coverage: they throw on about ${pct(o.passRate)} of plays.` : `More run stops: they run on about ${pct(1 - o.passRate)} of plays.` });
    n.push({ w: Math.abs(o.deepRate - 0.15) * 2, t: o.deepRate >= 0.15 ? `Keep a lid on it: about ${pct(o.deepRate)} of their throws go deep.` : `Squeeze the short game: few of their throws go deep.` });
    n.push({ w: Math.abs(o.screenRate - 0.08) * 3, t: o.screenRate >= 0.08 ? `Screen alerts: they throw screens on about ${pct(o.screenRate)} of plays.` : `Pin the ears back: they rarely throw screens.` });
  }
  return n.filter(x => x.w >= 0.05).sort((a, b) => b.w - a.w).slice(0, 3).map(x => x.t);
}

/** Build this week's plan from the book: carry part of last week forward (stubborn coaches more), then score the rest by taste, roster, matchup and results. */
export function buildGamePlan(i: { book: Playbook; coach: Coach; team: Team; opponent: OpponentReport | null; opponentId: string | null; previous: GamePlan | null; usage: UsageSummary; week: number; lib: Library }): GamePlan {
  const { book, coach, lib } = i, side = book.side, rng = createRng(0).fork(`plan:${coachKey(coach)}:${i.week}:${i.opponentId}`);
  const [lo, hi] = PLAN_SIZE[side], size = rng.int(lo, hi);
  const inBook = new Set(book.playIds);
  const byId = side === 'offense' ? new Map(lib.offense.map(p => [p.id, p as OffensePlay | DefenseCall])) : new Map(lib.defense.map(d => [d.id, d as OffensePlay | DefenseCall]));
  // Carry-forward order: proven plays, then untried ones; plays that clearly failed (3+ calls, under 30%) are not carried and must win their place back.
  const rate = (id: string) => { const u = i.usage[id]; return u && u.calls > 0 ? u.successes / u.calls : 0.45; };
  const failed = (id: string) => { const u = i.usage[id]; return !!u && u.calls >= 3 && u.successes / u.calls < 0.3; };
  const flex = coach.personality.flexibility / 100;
  const keepN = i.previous ? Math.round(size * (0.15 + 0.6 * (1 - coach.personality.flexibility / 100))) : 0;
  const keep = (i.previous?.playIds ?? []).filter(id => inBook.has(id) && !failed(id)).map((id, k) => ({ id, k })).sort((a, b) => rate(b.id) - rate(a.id) || a.k - b.k).slice(0, keepN).map(x => x.id);
  const taste = side === 'offense' ? offenseTaste(coach) : defenseTaste(coach), fit = side === 'offense' ? rosterFit(i.team) : null;
  const seen = i.opponent ? perceive(i.opponent, coach, rng) : null;
  const ranked = book.playIds.map(id => { const p = byId.get(id)!;
    // Flexible coaches lean harder on this week's matchup and try more new things.
    return { id, s: tasteScore(p, taste, lib) + (fit ? rosterTerm(p, fit) : 0) + (seen ? matchup(p, seen) * (0.2 + 1.3 * flex) : 0) + results(i.usage[id]) + rng.normal(0, 0.05 + 0.75 * flex) }; })
    .sort((a, b) => b.s - a.s || a.id.localeCompare(b.id)).map(x => x.id);
  return { side, coachId: coach.id, week: i.week, opponentId: i.opponentId, playIds: pick(ranked, planRequirements(side, lib), size, keep), notes: notesFor(side, seen) };
}

export function validateGamePlan(p: GamePlan, book: Playbook, lib: Library): string[] {
  const errs: string[] = [], inBook = new Set(book.playIds), [lo, hi] = PLAN_SIZE[p.side];
  if (p.playIds.length < lo || p.playIds.length > hi) errs.push(`${p.side} plan size ${p.playIds.length} outside ${lo}–${hi}`);
  if (new Set(p.playIds).size !== p.playIds.length) errs.push('duplicate plays in plan');
  for (const id of p.playIds) if (!inBook.has(id)) errs.push(`play ${id} is not in the book`);
  for (const r of planRequirements(p.side, lib)) { const n = p.playIds.filter(r.ok).length; if (n < r.min) errs.push(`gap: ${r.name} has ${n} < ${r.min}`); }
  return errs;
}
