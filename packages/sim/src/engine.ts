import { createRng, type Rng } from '@fgm/core';
import type { SituationTag } from '@fgm/people';
import type { Actor } from './actors.js';
import { CheckLog } from './checks.js';
import { DT, HALF_WIDTH } from './constants.js';
import { integrate } from './kinematics.js';
import type { DefenseCall, OffensePlay } from './playbook/schema.js';
import type { BlockAssignment } from './rules/protection.js';

export type Brain = (self: Actor, w: World) => void;
/** A live block: an assignment plus engagement state. */
export interface Block extends BlockAssignment {
  pathIdx: number; engagedAt?: number; shedAt?: number; push: number; drive: number; done: boolean; help: boolean;
}
export interface BallFlight { t0: number; T: number; fromX: number; fromY: number; toX: number; toY: number; apex: number; target: string | null }
export interface BallState { mode: 'snap' | 'held' | 'air' | 'pitch' | 'kick' | 'loose' | 'dead'; x: number; y: number; z: number; holder: Actor | null; flight?: BallFlight }
export interface PastState { x: number; y: number; vx: number; vy: number }
export interface World {
  t: number; rng: Rng; actors: Actor[]; byId: Map<string, Actor>; brains: Map<string, Brain>;
  ball: BallState; log: CheckLog; events: { t: number; kind: string; actor?: string }[];
  play?: OffensePlay; call?: DefenseCall; losY: number; tags: SituationTag[];
  blocks: Block[]; hist: Map<string, PastState[]>;
  carrier: Actor | null; scramble: boolean; dead: string | null; deadAt: number;
  /** Brain used by whoever carries the ball (set by setup). */
  carrierBrain?: Brain;
  /** Brain for players near a loose ball (set by setup). */
  looseBrain?: Brain;
  /** Extra per-step systems (tackles, ball, end conditions) added by later modules. */
  systems: ((w: World) => void)[];
  /** Free-form shared state for brains (coverage map, reads, etc.). */
  shared: Record<string, unknown>;
}

export function actor(w: World, id: string): Actor { const a = w.byId.get(id); if (!a) throw new Error(`no actor ${id}`); return a; }
export const offense = (w: World) => w.actors.filter(a => a.side === 'O');
export const defense = (w: World) => w.actors.filter(a => a.side === 'D');

/** Where `a` was `lag` seconds ago (perception), from the history buffer. */
export function past(w: World, a: Actor, lag: number): PastState {
  const h = w.hist.get(a.id);
  if (!h || h.length === 0) return a;
  return h[Math.max(0, h.length - 1 - Math.round(lag / DT))];
}

export function addBlock(w: World, b: BlockAssignment): Block {
  const block: Block = { ...b, pathIdx: 0, push: 0, drive: 0, done: false, help: false };
  w.blocks.push(block); return block;
}
export const blockOn = (w: World, defender: Actor): Block | undefined =>
  w.blocks.find(b => b.target === defender.slot && !b.done && b.engagedAt !== undefined && (b.kind !== 'help'));

/** Soft separation (wrapped tacklers and a carrier's teammates may come closer). */
export function separate(w: World): void {
  const n = w.actors.length, start = w.actors.map(a => [a.x, a.y]);
  for (let it = 0; it < 2; it++) for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = w.actors[i], b = w.actors[j], same = a.side === b.side;
    const min = a.mem.wrap !== undefined || b.mem.wrap !== undefined || (same && (a === w.carrier || b === w.carrier)) ? 0.7 : same ? 0.95 : 1.02;
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01;
    if (d >= min) continue;
    const m = ((min - d) / 2) * (same ? 0.5 : 0.9), ux = dx / d, uy = dy / d;
    a.x -= ux * m; a.y -= uy * m; b.x += ux * m; b.y += uy * m;
  }
  // Bodies give way gradually: separation never moves anyone more than 0.03 yd per step (~0.9 yd/s).
  w.actors.forEach((a, k) => { const dx = a.x - start[k][0], dy = a.y - start[k][1], d = Math.hypot(dx, dy); if (d > 0.03) { a.x = start[k][0] + (dx / d) * 0.03; a.y = start[k][1] + (dy / d) * 0.03; } });
}

export function stepWorld(w: World): void {
  for (const a of w.actors) { const h = w.hist.get(a.id) ?? []; h.push({ x: a.x, y: a.y, vx: a.vx, vy: a.vy }); if (h.length > 60) h.shift(); w.hist.set(a.id, h); }
  if (w.dead) {
    const k = Math.exp(-2.6 * DT), out = Math.exp(-8 * DT);
    // After the whistle everyone eases up; anyone past the sideline pulls up hard; a tackled runner and his tacklers lie where they fell.
    for (const a of w.actors) { if (a.mem.down) { a.vx = 0; a.vy = 0; } const m = Math.abs(a.y) > HALF_WIDTH ? out : k; a.vx *= m; a.vy *= m; integrate(a); }
    if (w.ball.holder) { w.ball.x = w.ball.holder.x + 0.35; w.ball.y = w.ball.holder.y + 0.2; }
    else { w.ball.flight = undefined; w.ball.z = Math.max(0.1, w.ball.z - 4 * DT); }
    w.t += DT; return;
  }
  for (const a of w.actors) {
    const carrying = a === w.carrier && (a.slot !== 'QB' || w.scramble || a.side === 'D' || a.mem.wrap !== undefined || w.play?.kind === 'run');
    const chasingLoose = w.ball.mode === 'loose' && w.looseBrain && a.mem.wrap === undefined && (a.mem.grounded as number ?? 0) <= w.t && Math.hypot(a.x - w.ball.x, a.y - w.ball.y) < 8;
    (carrying && w.carrierBrain ? w.carrierBrain : chasingLoose ? w.looseBrain : w.brains.get(a.id))?.(a, w);
  }
  for (const a of w.actors) integrate(a);
  separate(w);
  for (const sys of w.systems) sys(w);
  w.t += DT;
}

export interface MiniWorldOpts { actors: Actor[]; brains?: Record<string, Brain>; seed?: number; play?: OffensePlay; call?: DefenseCall; losY?: number; tags?: SituationTag[] }
/** Small world for tests: chosen actors and brains, no full play. */
export function miniWorld(o: MiniWorldOpts): World {
  const w: World = {
    t: 0, rng: createRng(o.seed ?? 1), actors: o.actors, byId: new Map(o.actors.map(a => [a.id, a])), brains: new Map(Object.entries(o.brains ?? {})),
    ball: { mode: 'held', x: 0, y: 0, z: 1, holder: null }, log: new CheckLog(() => w.t), events: [], play: o.play, call: o.call, losY: o.losY ?? 0,
    tags: o.tags ?? [], blocks: [], hist: new Map(), carrier: null, scramble: false, dead: null, deadAt: 0, systems: [], shared: {},
  };
  return w;
}
export const runFor = (w: World, seconds: number) => { const end = w.t + seconds; while (w.t < end - 1e-9 && !w.dead) stepWorld(w); };
