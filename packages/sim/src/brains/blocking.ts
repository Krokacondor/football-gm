import type { Rng } from '@fgm/core';
import type { SituationTag } from '@fgm/people';
import type { Actor } from '../actors.js';
import { clamp, opposed, PASS_EDGE_SPAN, ratingEdge } from '../checks.js';
import { addBlock, blockOn, type Brain, type World } from '../engine.js';
import { foulCheck } from '../game/penalties.js';
import { effective } from '../ratings.js';
import { convoy } from './carrier.js';
import { go, qbOf, sideOf, slow } from './common.js';

type Tags = readonly SituationTag[];
/** Pass-block hold time (plan E): seconds a blocker holds at an even matchup, per point of margin, help bonus, and the contest noise. */
/** Run-block outcome (plan E): drive yards at an even matchup and per point of margin; seconds before the defender sheds. */
/** Blocker's edge in the near-ball shed check (plan E). */
export const RUN_HOLD_NEAR = 12, STALK_HOLD_NEAR = -4;
export const RUN_DRIVE_BASE = 1.3, RUN_SHED_BASE = 1.5, RUN_SHED_SLOPE = 0.03;
export const PASS_HOLD_BASE = 5.0, PASS_HOLD_SLOPE = 0.075, PASS_HOLD_HELP = 1.1, PASS_BLOCK_NOISE = 10;
export function passBlockOutcome(rng: Rng, blocker: Actor, rusher: Actor, help: boolean, tags: Tags) {
  const bt = { tags: [...tags, 'passPro' as const] }, rt = { tags: [...tags, 'passRush' as const] };
  const power = effective(rusher, 'powerRush', rt) >= effective(rusher, 'finesseRush', rt);
  const bVal = 0.6 * effective(blocker, power ? 'passBlockPower' : 'passBlockFinesse', bt) + 0.4 * effective(blocker, 'strength', bt);
  const rVal = 0.6 * effective(rusher, power ? 'powerRush' : 'finesseRush', rt) + 0.4 * effective(rusher, 'strength', rt);
  const margin = opposed(rng, ratingEdge(bVal - rVal, PASS_EDGE_SPAN), 0, PASS_BLOCK_NOISE);   // saturating edge (plan E task 10)
  return { margin, move: power ? 'power' : 'finesse', holdTime: clamp(PASS_HOLD_BASE + PASS_HOLD_SLOPE * margin + (help ? PASS_HOLD_HELP : 0), 1.05, 7), push: clamp(0.62 - 0.02 * margin, 0.1, 1.3) };
}
export function runBlockOutcome(rng: Rng, blocker: Actor, defender: Actor, tags: Tags) {
  const bt = { tags: [...tags, 'runBlock' as const] }, dt = { tags: [...tags, 'runDefense' as const] };
  const bVal = 0.6 * effective(blocker, 'runBlock', bt) + 0.4 * effective(blocker, 'strength', bt);
  const dVal = 0.6 * effective(defender, 'blockShedding', dt) + 0.4 * effective(defender, 'strength', dt);
  const margin = opposed(rng, bVal, dVal, 10);
  return { margin, drive: clamp(RUN_DRIVE_BASE + 0.03 * margin, -0.9, 2.8), shedAfter: clamp(RUN_SHED_BASE + RUN_SHED_SLOPE * margin + rng.normal(0, 0.3), 0.35, 4) };
}

const myBlock = (w: World, a: Actor) => w.blocks.find(b => b.blocker === a.slot && !b.done);
const targetOf = (w: World, slot: string | undefined) => (slot ? w.byId.get(`D:${slot}`) : undefined);

export const passBlock: Brain = (self, w) => {
  const qb = qbOf(w), b = myBlock(w, self);
  // A scramble: a lineman still on his man stays on him (plan E task 8: every blocker let go at once and the rush ran the QB down).
  if ((w.carrier && w.carrier !== qb) || (w.scramble && !b)) { convoy(self, w); return; }
  if (w.ball.mode === 'air') { go(self, w, self.x + 1, self.y, { k: 0.3 }); return; }
  if (!b) { go(self, w, qb.x + 1.6, qb.y + (self.y - qb.y) * 0.7, { k: 0.5 }); return; }
  const d = targetOf(w, b.target);
  if (self.mem.hx === undefined) { const out = sideOf(self.y, w.losY); self.mem.hx = self.x - (self.slot.endsWith('T') ? 2.3 : 1.6); self.mem.hy = self.y + (self.slot.endsWith('T') ? out * 0.5 : 0); }
  if (!d) { go(self, w, self.mem.hx as number, self.mem.hy as number, { k: 0.6 }); return; }
  const gx = qb.x + 0.2, gy = qb.y, L = Math.hypot(gx - d.x, gy - d.y) || 1, gap = b.kind === 'help' ? 1.25 : 1.1;
  let tx = d.x + ((gx - d.x) / L) * gap, ty = d.y + ((gy - d.y) / L) * gap + (b.kind === 'help' ? Math.sign(self.y - d.y) * 0.9 : 0);
  if (b.engagedAt === undefined && b.kind === 'pass' && d.x > (self.mem.hx as number) + 1.2) { tx = self.mem.hx as number; ty = (self.mem.hy as number) + clamp((d.y - (self.mem.hy as number)) * 0.35, -1, 1); }
  go(self, w, tx, ty, { cap: b.engagedAt !== undefined ? 2.8 : 3.4 });
  if (b.kind === 'help') return;
  if (b.engagedAt === undefined && Math.hypot(self.x - d.x, self.y - d.y) < 1.45) {
    const help = w.blocks.some(o => o.kind === 'help' && o.target === b.target && !o.done);
    const r = passBlockOutcome(w.rng, self, d, help, w.tags);
    b.engagedAt = w.t; b.shedAt = w.t + r.holdTime; b.push = r.push; b.help = help;
    // A beaten blocker grabs: holding is a check on his discipline.
    if (r.margin < -8) foulCheck(w, 'holdingO', self, 0.03, { margin: Math.round(r.margin) });
    w.log.add({ kind: 'passBlock', actors: [self.id, d.id], inputs: { margin: Math.round(r.margin) }, margin: r.margin, ok: r.holdTime > 2.5,
      outcome: r.holdTime > 3.4 ? 'anchors' : r.holdTime > 2.5 ? 'holds' : `losing to the ${r.move} rush` });
  }
  if (b.engagedAt !== undefined && b.shedAt !== undefined && w.t > b.shedAt) {
    b.done = true; d.mem.free = 1; slow(self, w, 0.9, 0.35);
    w.log.add({ kind: 'shed', actors: [d.id, self.id], inputs: { seconds: Math.round((w.t - b.engagedAt) * 10) / 10 }, ok: false, outcome: `${d.slot} beats ${self.slot}` });
  }
};

export const runBlock: Brain = (self, w) => {
  const b = myBlock(w, self);
  if (!b) { if (w.carrier) convoy(self, w); else go(self, w, self.x + 1.5, self.y, { k: 0.5 }); return; }
  const d = targetOf(w, b.target);
  if (b.setUntil !== undefined && w.t < b.setUntil) { self.mem.hx ??= self.x - 1.3; go(self, w, self.mem.hx as number, self.y, { k: 0.5 }); return; }
  if (b.kind === 'pull' && b.path && b.pathIdx < b.path.length && b.engagedAt === undefined) {
    const [px, py] = b.path[b.pathIdx]; go(self, w, px, py, { arrive: false });
    if (Math.hypot(self.x - px, self.y - py) < 1.1) b.pathIdx++;
    if (d && Math.hypot(self.x - d.x, self.y - d.y) < 1.5) engage(self, w, b, d);
    return;
  }
  if (b.kind === 'double' && b.climbTo && b.engagedAt !== undefined) {
    const lb = targetOf(w, b.climbTo);
    if (lb && (w.t - b.engagedAt > 0.65 || lb.x < 3)) {
      b.done = true; addBlock(w, { blocker: self.slot, kind: 'run', target: b.climbTo, dir: b.dir });
      w.log.add({ kind: 'runBlock', actors: [self.id, lb.id], inputs: {}, ok: true, outcome: 'climbs to the second level' });
      return;
    }
  }
  if (!d) { go(self, w, self.x + 3, self.y + (b.dir?.[1] ?? 0), { k: 0.7 }); return; }
  const dir = b.dir ?? [1, 0];
  if (b.engagedAt === undefined) {
    const stalk = b.kind === 'stalk', T = clamp(Math.hypot(d.x - self.x, d.y - self.y) / 7, 0, 0.5);
    go(self, w, d.x + d.vx * T - (stalk ? 0.9 : 0.3), d.y + d.vy * T, { arrive: false, k: stalk ? 0.75 : 1 });
    if (Math.hypot(self.x - d.x, self.y - d.y) < (b.kind === 'double' ? 1.6 : 1.4)) engage(self, w, b, d);
    if (w.t > 3.4) b.done = true;
    return;
  }
  go(self, w, d.x - dir[0] * 1.02, d.y - dir[1] * 1.02, { cap: 4 });
  const near = w.carrier !== null && Math.hypot(w.carrier.x - d.x, w.carrier.y - d.y) < 2.2;
  // A defender next to the ball fights to get off the block: one shed check, retried every 0.5 s.
  if (near && w.t >= (self.mem.shedRetry as number ?? 0)) {
    self.mem.shedRetry = w.t + 0.5;
    const ctx = { tags: [...w.tags, 'runDefense' as const] };
    const stalk = b.kind === 'stalk', bonus = stalk ? STALK_HOLD_NEAR : RUN_HOLD_NEAR;   // receivers' stalk blocks are easier to shed than linemen's
    const m = opposed(w.rng, effective(d, stalk ? 'tackling' : 'blockShedding', ctx), effective(self, 'runBlock', { tags: [...w.tags, 'runBlock' as const] }) + bonus, 10);
    if (m > 0) b.shedAt = w.t;
  }
  if ((b.shedAt !== undefined && w.t >= b.shedAt + (near ? 0 : 0.9)) || Math.hypot(self.x - d.x, self.y - d.y) > 2.3) {
    b.done = true; d.mem.free = 1; slow(self, w, 0.4, 0.5);
    if (near) w.log.add({ kind: 'shed', actors: [d.id, self.id], inputs: {}, ok: false, outcome: `${d.slot} sheds ${self.slot}` });
  }
};

function engage(self: Actor, w: World, b: ReturnType<typeof myBlock> & object, d: Actor): void {
  const r = runBlockOutcome(w.rng, self, d, w.tags);
  const partner = b.kind === 'double' ? w.blocks.find(o => o !== b && o.kind === 'double' && o.target === b.target && o.engagedAt !== undefined) : undefined;
  b.engagedAt = w.t; b.drive = partner ? Math.max(r.drive, partner.drive) + 0.6 : r.drive; b.shedAt = w.t + r.shedAfter + (partner ? 0.8 : 0);
  if (r.drive < 0) foulCheck(w, 'holdingO', self, 0.08, { margin: Math.round(r.margin) });
  w.log.add({ kind: 'runBlock', actors: [self.id, d.id], inputs: { margin: Math.round(r.margin) }, margin: r.margin, ok: r.drive > 0.5,
    outcome: b.kind === 'stalk' ? (r.drive > 0.5 ? 'stalk block holds' : 'stalk block fails') : r.drive > 1.8 ? 'drives the defender off the ball' : r.drive > 0.5 ? 'gets movement' : r.drive > 0 ? 'stalemate' : 'pushed back' });
}
