import { createRng, RATING_KEYS, ROSTER_MINIMUMS, type Position, type Ratings } from '@fgm/core';
import { generateLeague, generatePlayer, overall, type League, type Player, type Team } from '@fgm/people';
import { makeActor, type Actor, type Side } from './actors.js';

/** Test helper: a player with every rating at `base` plus overrides. */
export function fakePlayer(over: Partial<Ratings> = {}, traits: string[] = [], pos: Position = 'WR', base = 60, id = 'p1'): Player {
  const ratings = Object.fromEntries(RATING_KEYS.map(k => [k, base])) as Ratings;
  Object.assign(ratings, over);
  return { id, firstName: 'Test', lastName: id, gender: 'woman', age: 25, heightIn: 72, weightLb: 200, college: 'X', experience: 3, throwsLeft: false,
    position: pos, secondary: [], ratings, potential: 70, morale: 50, condition: 100,
    personality: { ambition: 50, loyalty: 50, greed: 50, workEthic: 50, temperament: 50, leadership: 50, adaptability: 50, confidence: 50 }, traits };
}
export function actorWith(over: Partial<Ratings>, traits: string[] = [], o: { fatigue?: number; morale?: number; side?: Side; slot?: string; pos?: Position; x?: number; y?: number; base?: number } = {}): Actor {
  const p = fakePlayer(over, traits, o.pos ?? 'WR', o.base ?? 60, o.slot ?? 'p1');
  p.morale = o.morale ?? 50;
  return makeActor(p, o.side ?? 'O', o.slot ?? 'X', o.x ?? 0, o.y ?? 0, o.fatigue ?? 0);
}

import type { Brain, World } from './engine.js';
import { miniWorld } from './engine.js';
import { alignDefense, alignOffense, receiverRanks } from './playbook/align.js';
import { CORE_LIBRARY, frontOf } from './playbook/core.js';

/** A full 22-man world at alignment with equal ratings, for behaviour tests. Brains are chosen by the caller. */
export function alignedWorld(playId: string, callId: string, o: { seed?: number; is34?: boolean; losY?: number; rating?: number;
  brains?: (a: Actor, w: World) => Brain | undefined; over?: (a: Actor) => void } = {}): World {
  const lib = CORE_LIBRARY, losY = o.losY ?? 0;
  const play = lib.offense.find(p => p.id === playId)!, call = lib.defense.find(d => d.id === callId)!;
  const f = lib.formations.find(x => x.id === play.formationId)!, off = alignOffense(f, losY), ranks = receiverRanks(off, losY);
  const front = frontOf(lib, call, o.is34 ?? false), def = alignDefense(front, call, off, ranks, losY);
  const posOf = (slot: string, side: Side): Position => side === 'O'
    ? ({ QB: 'QB', RB: 'RB', FB: 'FB', X: 'WR', Z: 'WR', H: 'WR', H2: 'WR', H3: 'WR', Y: 'TE', Y2: 'TE', Y3: 'TE', LT: 'OT', RT: 'OT', LG: 'OG', RG: 'OG', C: 'C' } as Record<string, Position>)[slot]
    : (front.slots.find(s => s.slot === slot)!.role === 'DL' ? 'IDL' : ({ EDGE: 'EDGE', LB: 'LB', CB: 'CB', NB: 'CB', DB: 'CB', S: 'S' } as Record<string, Position>)[front.slots.find(s => s.slot === slot)!.role]);
  const gen = createRng((o.seed ?? 1) * 7717 + 13);
  const actors = [...off.map(a => ({ a, side: 'O' as Side })), ...def.map(a => ({ a, side: 'D' as Side }))].map(({ a, side }) => {
    // Realistic position profiles by default (talent 0.4 = typical starter); a fixed `rating` makes everyone identical.
    const p = o.rating !== undefined ? fakePlayer({}, [], posOf(a.slot, side), o.rating, `${side}${a.slot}`)
      : { ...generatePlayer(gen, `${side}${a.slot}`, { position: posOf(a.slot, side), talent: 0.4 }), traits: [] as string[], morale: 50 };
    const act = makeActor(p, side, a.slot, a.x, a.y, 0); o.over?.(act); return act;
  });
  const w = miniWorld({ actors, seed: o.seed ?? 1, play, call, losY });
  w.shared.front = front; w.shared.ranks = ranks; w.shared.offAlign = off; w.shared.defAlign = def;
  if (o.brains) for (const a of actors) { const b = o.brains(a, w); if (b) w.brains.set(a.id, b); }
  return w;
}

/** Test helper: the team cut down to the roster minimums, keeping the best players by overall at each position group. */
export function trimToMinimums(team: Team): Player[] {
  const out: Player[] = [];
  for (const [g, min] of Object.entries(ROSTER_MINIMUMS)) {
    const inGroup = team.players.filter(p => (g === 'RB+FB' ? p.position === 'RB' || p.position === 'FB' : p.position === g));
    out.push(...inGroup.sort((a, b) => overall(b.ratings, b.position) - overall(a.ratings, a.position)).slice(0, min));
  }
  return out;
}

import { simulatePlay, type PlayResult } from './play.js';
import { FRONTS } from './playbook/library/fronts.js';
import type { Library, OffensePlay, RunConcept } from './playbook/schema.js';

let league7: League | undefined;
/** Test helper: one play from league seed 7, team 0 on offense against team 1. `tweak` edits the offense, `tweakDefense` the defense. */
export function runOn(lib: Library, playId: string, callId: string, seed: number,
  o: { losX?: number; losY?: number; down?: 1 | 2 | 3 | 4; distance?: number; flip?: boolean; tweak?: (t: Team) => Team; tweakDefense?: (t: Team) => Team } = {}): PlayResult {
  league7 ??= generateLeague(7, 16);
  const id = (t: Team) => t, tw = o.tweak ?? id, td = o.tweakDefense ?? id;
  const play = lib.offense.find(p => p.id === playId), call = lib.defense.find(d => d.id === callId);
  if (!play || !call) throw new Error(`runOn: unknown play ${playId} or call ${callId}`);
  return simulatePlay({ offense: tw(league7.teams[0]), defense: td(league7.teams[1]), play, call, flip: o.flip ?? false, losX: o.losX ?? 30, losY: o.losY ?? 0,
    down: o.down ?? 1, distance: o.distance ?? 10, fatigue: new Map(), library: lib, seed });
}
/** Test helper: the library with one call moved to another front (all FRONTS made available). */
export function withFront(lib: Library, callId: string, frontId: string): Library {
  const have = new Set(lib.fronts.map(f => f.id));
  return { ...lib, fronts: [...lib.fronts, ...FRONTS.filter(f => !have.has(f.id))], defense: lib.defense.map(d => (d.id === callId ? { ...d, frontId } : d)) };
}
/** Test helper: the defensive slot names on the field in a play. */
export const defSlots = (r: PlayResult): string[] => r.actors.filter(a => a.side === 'D').map(a => a.slot);

/** Test library: the core plays plus one play per plan C run scheme. */
const run = (id: string, formationId: string, concept: RunConcept, carrier: 'RB' | 'FB' | 'QB', aimY: number): OffensePlay =>
  ({ id, name: id, formationId, kind: 'run', run: { concept, carrier, aimY }, dropSteps: 0, tags: [] });
export const RUNS: Library = { ...CORE_LIBRARY, offense: [...CORE_LIBRARY.offense,
  run('toss-i', 'i-21', 'toss', 'RB', 8), run('draw-gun', 'gun-11-2x2', 'draw', 'RB', 1), run('sneak-i', 'i-21', 'sneak', 'QB', 0.3),
  run('dive-i', 'i-21', 'dive', 'FB', 0.9), run('qbdraw-gun', 'gun-11-2x2', 'qbDraw', 'QB', 1), run('duo-sb', 'sb-12', 'duo', 'RB', 0.5),
  run('counter-i', 'i-21', 'counter', 'RB', 2.8), run('trap-i', 'i-21', 'trap', 'RB', 1.5), run('iso-i', 'i-21', 'iso', 'RB', 1.8)] };

export const range = (n: number, from = 1): number[] => Array.from({ length: n }, (_, i) => i + from);
/** Map `f` over seeds from..from+n−1, yielding to the event loop at least once a second: a worker blocked for 60 s misses vitest's RPC timeout. */
export async function sims<T>(n: number, f: (seed: number) => T, from = 1): Promise<T[]> {
  const out: T[] = [];
  let last = performance.now();
  for (let i = 0; i < n; i++) {
    if (performance.now() - last > 1000) { await new Promise<void>(r => setImmediate(r)); last = performance.now(); }
    out.push(f(i + from));
  }
  return out;
}
export const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
/** Share of seeds 1..n for which f is true. */
export const share = (n: number, f: (seed: number) => boolean): number => range(n).filter(f).length / n;
const ballTo = (r: PlayResult) => r.events.find(e => e.kind === 'handoff' || e.kind === 'keep');
const frameAt = (r: PlayResult, t: number) => r.frames.reduce((b, f) => (Math.abs(f.t - t) < Math.abs(b.t - t) ? f : b));
const idx = (r: PlayResult, id: string) => r.actors.findIndex(a => a.id === id);
/** Time the ball reached its carrier (handoff, pitch or QB keep); Infinity if never. */
export const handoffT = (r: PlayResult): number => ballTo(r)?.t ?? Infinity;
/** Slot of the run's ball carrier. */
export const carrierSlot = (r: PlayResult): string | undefined => r.actors.find(a => a.id === ballTo(r)?.actor)?.slot;
/** Lateral position of the carrier and of the QB when the ball reached the carrier. */
export const meshY = (r: PlayResult): number => { const f = frameAt(r, handoffT(r)); return f.pos[2 * idx(r, ballTo(r)!.actor!) + 1]; };
export const qbY = (r: PlayResult): number => { const f = frameAt(r, handoffT(r)); return f.pos[2 * idx(r, 'O:QB') + 1]; };
/** Mean depth of the five offensive linemen at time t. */
export const olMeanX = (r: PlayResult, t: number): number => { const f = frameAt(r, t); return ['LT', 'LG', 'C', 'RG', 'RT'].reduce((s, o) => s + f.pos[2 * idx(r, `O:${o}`)], 0) / 5; };

/** Mean depth of linebacker-role defenders at time t over 40 seeds vs Cover 3 (defense optionally tweaked). */
export function meanLbX(lib: Library, playId: string, t: number, tweakDefense?: (t: Team) => Team): number {
  const xs: number[] = [];
  for (const s of range(40)) {
    const r = runOn(lib, playId, 'c3-sky', s, { tweakDefense }), f = frameAt(r, t);
    r.actors.forEach((a, k) => { if (a.side === 'D' && ['WLB', 'MLB', 'SLB', 'LILB', 'RILB'].includes(a.slot)) xs.push(f.pos[2 * k]); });
  }
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}
/** Mean time of the first throw over 40 seeds vs Cover 3 (plays without a throw are skipped). */
export function meanThrowT(lib: Library, playId: string): number {
  const ts = range(40).map(s => runOn(lib, playId, 'c3-sky', s).events.find(e => e.kind === 'throw')?.t).filter((t): t is number => t !== undefined);
  return ts.reduce((a, b) => a + b, 0) / ts.length;
}
/** True when a bootleg's throw left from 5+ yd outside the ball, on the side away from the fake. */
export function bootSideOk(r: PlayResult): boolean {
  const th = r.events.find(e => e.kind === 'throw'); if (!th) return false;
  const f = frameAt(r, th.t), y = f.pos[2 * idx(r, 'O:QB') + 1], fake = Math.sign((r.actors.find(a => a.id === 'O:QB')!.mem.fakeSign as number) ?? 1);
  return Math.abs(y) >= 5 && Math.sign(y) === -fake;
}

import { LIBRARY } from './playbook/library/index.js';
import type { DefenseCall } from './playbook/schema.js';
const offById = new Map(LIBRARY.offense.map(p => [p.id, p])), defById = new Map(LIBRARY.defense.map(d => [d.id, d]));
/** Library lookups by id (throw on unknown ids). */
export const byId = (id: string): OffensePlay => { const p = offById.get(id); if (!p) throw new Error(`no play ${id}`); return p; };
export const dById = (id: string): DefenseCall => { const d = defById.get(id); if (!d) throw new Error(`no call ${id}`); return d; };
/** Pearson correlation of two equal-length series. */
export function pearson(a: number[], b: number[]): number {
  const n = a.length, ma = a.reduce((x, y) => x + y, 0) / n, mb = b.reduce((x, y) => x + y, 0) / n;
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < n; i++) { sab += (a[i] - ma) * (b[i] - mb); saa += (a[i] - ma) ** 2; sbb += (b[i] - mb) ** 2; }
  return sab / Math.sqrt(saa * sbb || 1);
}
/** Mean pairwise Jaccard overlap of the books' play sets. */
export function meanJaccard(books: { playIds: string[] }[]): number {
  let sum = 0, n = 0;
  for (let i = 0; i < books.length; i++) for (let j = i + 1; j < books.length; j++) {
    const a = new Set(books[i].playIds), inter = books[j].playIds.filter(x => a.has(x)).length;
    sum += inter / (a.size + books[j].playIds.length - inter); n++;
  }
  return sum / Math.max(1, n);
}

import type { Coach } from '@fgm/people';
import type { OpponentReport } from './books/opponent.js';
/** Test helper: a neutral opponent report with overrides on either side's rates. */
export function report(o: Partial<OpponentReport['offense'] & OpponentReport['defense']> = {}): OpponentReport {
  return { offense: { passRate: o.passRate ?? 0.58, deepRate: o.deepRate ?? 0.15, screenRate: o.screenRate ?? 0.08, personnel: o.personnel ?? { '11': 0.6, '12': 0.25, '21': 0.15 } },
    defense: { blitzRate: o.blitzRate ?? 0.25, manRate: o.manRate ?? 0.45, lightBoxRate: o.lightBoxRate ?? 0.5 } };
}
/** Test helper: the coach with a different flexibility. */
export const withFlex = (c: Coach, flexibility: number): Coach => ({ ...c, personality: { ...c.personality, flexibility } });
/** Test helper: every tight end on the roster rated 30 across the board. */
export const withWeakTEs = (t: Team): Team => ({ ...t, players: t.players.map(p => (p.position === 'TE' ? { ...p, ratings: Object.fromEntries(Object.keys(p.ratings).map(k => [k, 30])) as Ratings } : p)) });

/** Share of xs for which pred holds. */
export const frac = <T>(xs: T[], pred: (x: T) => boolean): number => (xs.length ? xs.filter(pred).length / xs.length : 0);
export const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
