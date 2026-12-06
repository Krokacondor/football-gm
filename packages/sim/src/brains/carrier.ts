import type { Actor } from '../actors.js';
import { clamp } from '../checks.js';
import { HALF_WIDTH } from '../constants.js';
import { addBlock, blockOn, type Brain, type World } from '../engine.js';
import { effective } from '../ratings.js';
import { runBlockOutcome } from './blocking.js';
import { ballThreat, chase, go, qbOf, runCarrierOf, slow } from './common.js';
import { drivenByBlock } from './rush.js';

/** Seconds after the handoff the back runs the scripted path; then how strongly vision still pulls him to the designed hole while behind the line. */
export const AIM_COMMIT = 0.3, AIM_PULL = 1.2;
/** How deep an under-center QB drops on a draw to meet the back (yd behind the line). */
export const DRAW_DROP = -4.2;
/** QB draw from the gun (plan E task 9): a hitch, not a drop, and he takes off at QB_DRAW_KEEP s (was a 1 yd drop and 0.8 s: stuffed 98%). */
export const QB_DRAW_HITCH = 0.3, QB_DRAW_KEEP = 0.55;
/** How wide a scrambling QB behind the line gives an engaged defender (yd; a back gives 1.7). */
export const SCRAMBLE_WALL = 2.8;
/** Ball-carrier vision: sample headings, score progress against threats, turn at a rate set by vision and agility. */
export const carrier: Brain = (self, w) => {
  if (self.mem.wrap !== undefined) {
    // Wrapped up: momentum dies at the wrap's decay rate while he keeps driving toward the goal (contact.ts wrapPhysics).
    const k = Math.exp(-(self.mem.wrapDecay as number ?? 5) / 30), drive = (self.mem.wrapDrive as number ?? 0.4) * (self.side === 'O' ? 1 : -1);
    self.vx = self.vx * k + drive / 30; self.vy *= k; return;
  }
  const aim = self.mem.aim as [number, number][] | undefined;
  if (aim && aim.length && self.x < -1.5) {
    if (Math.hypot(self.x - aim[0][0], self.y - aim[0][1]) < 1) aim.shift();
  }
  // Behind the line he presses the designed hole: scripted through the mesh, then vision with a pull toward the aim point (plan E).
  const pressing = !!aim && aim.length > 0 && self.x < -1.5;
  if (pressing && w.t - (self.mem.since as number ?? 0) < AIM_COMMIT) {
    const [ax, ay] = aim![0]; go(self, w, ax, ay, { arrive: false, k: aim!.length > 1 ? 0.62 : 0.72 });
    self.mem.head = Math.atan2(self.vy, Math.max(0.1, self.vx));
    return;
  }
  const isQb = self.slot === 'QB' && self.side === 'O', ctx = { tags: w.tags };
  // The offense attacks +x; a defender carrying after a turnover attacks −x. Headings are absolute angles; candidates fan around the attack direction.
  const base = self.side === 'O' ? 0 : Math.PI;
  const near = w.actors.filter(d => d.side !== self.side).reduce((m, d) => Math.min(m, Math.hypot(d.x - self.x, d.y - self.y)), 99);
  if (isQb && w.scramble && self.x > 0.5 && near < 1.5) { self.mem.wrap = w.t; self.mem.fp = self.x; self.mem.slid = true; w.events.push({ t: w.t, kind: 'slide', actor: self.id }); return; }
  const v = Math.max(5.5, Math.hypot(self.vx, self.vy)), head = self.mem.head as number ?? base;
  const hemmed = Math.abs(self.y) > HALF_WIDTH - 3 && near < 3;
  const pocket = isQb && w.scramble && self.x < 0;
  let best = -1e9, bestA = head;
  for (let a = -1.5; a <= 1.5001; a += 0.1) {
    const ang = base + a;
    let s = 0;
    for (const T of pocket ? [0.3, 0.65, 1.05, 1.5] : [0.3, 0.65, 1.05]) {
      const x = self.x + Math.cos(ang) * v * T, y = self.y + Math.sin(ang) * v * T;
      s += Math.cos(a) * 1.15;
      if (Math.abs(y) > HALF_WIDTH - 1) s += hemmed ? 0.6 : isQb ? -0.4 : -1.4;
      for (const d of w.actors) {
        if (d.side === self.side) continue;
        // A scrambling QB still behind the line treats the engaged line as a wall (plan E task 8: he cut back into the pile and was tackled by it).
        const bl = blockOn(w, d) !== undefined || (self.side === 'D' && (d.mem.slowUntil as number ?? 0) > w.t), q = bl ? 0.15 : 0.6, rad = bl ? (pocket ? SCRAMBLE_WALL : 1.7) : 3.2;
        const L = Math.hypot(d.x + d.vx * T * q - x, d.y + d.vy * T * q - y);
        if (L < rad) s -= (rad - L) * 0.8;
      }
      if (self.side === 'O') for (const b of w.blocks) {
        if (b.done || b.engagedAt === undefined) continue;
        const o = w.byId.get(`O:${b.blocker}`); if (!o || o === self) continue;
        const L = Math.hypot(o.x - x, o.y - y); if (L < 1.2) s -= (1.2 - L) * 0.7;
      }
    }
    s -= Math.abs(angleDiff(ang, head)) * 0.55;
    if (pressing) s -= Math.abs(angleDiff(ang, Math.atan2(aim![0][1] - self.y, aim![0][0] - self.x))) * AIM_PULL;
    if (s > best) { best = s; bestA = ang; }
  }
  const turn = 0.12 * (0.7 + effective(self, 'vision', ctx) / 200 + effective(self, 'agility', ctx) / 400);
  self.mem.head = head + clamp(angleDiff(bestA, head), -turn, turn);
  go(self, w, self.x + Math.cos(self.mem.head as number) * 4, self.y + Math.sin(self.mem.head as number) * 4, { arrive: false });
};
const angleDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/** Blockers after a catch, handoff or scramble: pick off the most dangerous unblocked defender near the ball. */
export const convoy: Brain = (self, w) => {
  const c = w.carrier; if (!c) return;
  const mine = w.blocks.find(b => b.blocker === self.slot && !b.done && b.engagedAt !== undefined);
  if (mine) { const d = w.byId.get(`D:${mine.target}`)!, dir = mine.dir ?? [1, 0]; go(self, w, d.x - dir[0] * 1.02, d.y - dir[1] * 1.02, { cap: 4 });
    if (w.t > (mine.shedAt ?? 0) || Math.hypot(self.x - d.x, self.y - d.y) > 2.3) { mine.done = true; d.mem.free = 1; } return; }
  let best: Actor | undefined, bs = 9;
  for (const d of w.actors) {
    if (d.side !== 'D' || blockOn(w, d)) continue;
    const mine = Math.hypot(self.x - d.x, self.y - d.y), toBall = Math.hypot(d.x - c.x, d.y - c.y);
    if (mine > 5 || toBall > 8) continue;                       // only defenders this blocker can actually reach in time
    const s = mine + toBall * 0.3; if (d.x > self.x - 1.5 && s < bs) { bs = s; best = d; }
  }
  if (!best) { go(self, w, c.x + 2, self.y + (c.y - self.y) * 0.4, { k: 0.7 }); return; }
  go(self, w, best.x - 0.6, best.y, { k: 0.85 });
  if (Math.hypot(self.x - best.x, self.y - best.y) < 1.25 && !((self.mem.slowUntil as number ?? 0) > w.t)) {
    const b = addBlock(w, { blocker: self.slot, kind: 'run', target: best.slot, dir: [0.8, best.y > c.y ? 0.6 : -0.6] });
    const r = runBlockOutcome(w.rng, self, best, w.tags); b.engagedAt = w.t; b.drive = r.drive; b.shedAt = w.t + r.shedAfter * 0.7;
    w.log.add({ kind: 'runBlock', actors: [self.id, best.id], inputs: { margin: Math.round(r.margin) }, margin: r.margin, ok: r.drive > 0.5, outcome: r.drive > 0.5 ? 'downfield block' : 'downfield block slips off' });
  }
};

/** Linebackers on run plays: flow to their fit until the read, then attack the ball. */
export const lbFit: Brain = (self, w) => {
  if (drivenByBlock(self, w)) return;
  const c = ballThreat(w);
  const close = Math.hypot(c.x - self.x, c.y - self.y) < 3;
  if (w.t < (self.mem.runRead as number ?? 0.9) && !close) { go(self, w, 4.2, clamp(self.y + (c.y - self.y) * 0.5, w.losY - 6, w.losY + 6), { k: 0.6 }); return; }
  // Read: fill the gap downhill while the ball is behind the line, then pursue.
  if (c.x < 0 && !close) { const fitY = c.y + c.vy * 0.5; go(self, w, 1.2, fitY, { k: 1, arrive: false }); return; }
  chase(self, w, c, 1);
};

const concept = (w: World) => w.play!.run!.concept;
/** Hand the ball to the runner and send him at the aim point. */
function giveBall(w: World, qb: Actor, rb: Actor, kind: 'handoff' | 'keep', ok = true): void {
  const s = (w.shared.runSign as number) ?? 1, aimAbs = w.losY + (w.shared.aimY as number);
  w.ball.mode = 'held'; w.ball.flight = undefined; w.ball.holder = rb; w.carrier = rb; rb.mem.since = w.t - 0.1;
  const c = concept(w);
  rb.mem.aim = c === 'toss' ? [[-1.6, aimAbs]] : c === 'draw' || c === 'qbDraw' ? [[0.3, aimAbs]] : [[-2.4, aimAbs - s * 0.6], [0.3, aimAbs]];
  rb.mem.head = Math.atan2(aimAbs - rb.y, 4);
  w.events.push({ t: w.t, kind, actor: rb.id });
  if (kind === 'handoff') w.log.add({ kind: 'mesh', actors: rb === qb ? [qb.id] : [qb.id, rb.id], inputs: {}, ok, outcome: ok ? 'clean handoff' : 'bobbled pitch, recovered' });
}

/** Quarterback on run plays: hand off (or pitch, or keep), then carry out the fake. */
export const qbHandoff: Brain = (qb, w) => {
  if (w.ball.mode === 'snap') return;
  const s = (w.shared.runSign as number) ?? 1, under = (w.shared.snapTime as number) < 0.3, c = concept(w);
  const rb = runCarrierOf(w)!;
  qb.mem.sx ??= qb.x;
  if (w.carrier && w.carrier !== qb) { go(qb, w, -8, w.losY - s * 5, { k: 0.6 }); return; }
  if (w.ball.mode === 'pitch') { go(qb, w, qb.x - 0.5, qb.y - s * 0.5, { k: 0.4 }); return; }
  if (w.ball.holder !== qb) return;
  if (rb === qb) {
    // Sneak: the QB is the runner from the snap. QB draw: drop, show pass, then keep.
    if (c === 'sneak' || w.t >= QB_DRAW_KEEP) { giveBall(w, qb, qb, 'keep'); return; }
    go(qb, w, (qb.mem.sx as number) - QB_DRAW_HITCH, w.losY, { k: 0.5 }); return;
  }
  if (c === 'toss') {
    // Pitch once the runner will catch it well outside the QB.
    const T = 0.35, px = rb.x + rb.vx * T, py = rb.y + rb.vy * T;
    if (Math.abs(py - qb.y) >= 3.6 || w.t > 1.2) {
      w.ball.mode = 'pitch'; w.ball.holder = null;
      w.ball.flight = { t0: w.t, T, fromX: qb.x, fromY: qb.y, toX: px, toY: py, apex: 0.2, target: rb.id };
    }
    return;
  }
  const draw = c === 'draw';
  // Under center he drops to meet the tailback (plan E task 8: a one-yard drop met him ~1.5 s after the snap); in the gun he shows pass in place.
  if (draw) go(qb, w, under ? Math.min((qb.mem.sx as number) - 1, DRAW_DROP) : (qb.mem.sx as number) - 1, w.losY - s * 0.2, { k: under ? 0.75 : 0.5 });
  else go(qb, w, under ? -3.2 : -5.3, w.losY - s * (under ? 0.5 : 0.1), { k: under ? 0.75 : 0.3 });
  const minT = draw ? 0.85 : c === 'dive' ? 0.3 : 0.5;
  if (w.t > minT && Math.hypot(rb.x - qb.x, rb.y - qb.y) < 1.15) giveBall(w, qb, rb, 'handoff');
};

/** Ball system part for pitches: a short flight caught with a mesh check (base 0.985, scaled by ball security). A bobble costs time, not the ball. */
export function pitchSystem(w: World): void {
  const f = w.ball.flight;
  if (w.ball.mode !== 'pitch' || !f) return;
  const u = (w.t - f.t0) / f.T;
  w.ball.x = f.fromX + (f.toX - f.fromX) * Math.min(1, u); w.ball.y = f.fromY + (f.toY - f.fromY) * Math.min(1, u); w.ball.z = 1.1 + Math.sin(Math.PI * clamp(u, 0, 1)) * f.apex;
  if (u < 1) return;
  const rb = w.byId.get(f.target!)!, qb = qbOf(w), reach = Math.hypot(rb.x - f.toX, rb.y - f.toY);
  const p = clamp(0.985 * (0.9 + effective(rb, 'ballSecurity', { tags: w.tags }) / 500), 0, 0.998) * (reach < 1.6 ? 1 : 0.5);
  const ok = w.rng.chance(p);
  if (!ok) { slow(rb, w, 0.7, 0.3); }
  giveBall(w, qb, rb, 'handoff', ok);
}

/** Runner before the handoff: path to the mesh point (draw: hold in protection first; toss: get width). */
export const rbToMesh: Brain = (rb, w) => {
  if (w.t < 0.25) return;
  const qb = qbOf(w), s = (w.shared.runSign as number) ?? 1, under = (w.shared.snapTime as number) < 0.3, c = concept(w);
  if (c === 'toss') { go(rb, w, Math.max(rb.x, -4.5), w.losY + s * 9, { arrive: false }); return; }
  if (c === 'draw' && w.t < 0.6) { go(rb, w, rb.x, rb.y + (qb.y - rb.y) * 0.1, { k: 0.3 }); return; }
  go(rb, w, qb.x + (under ? -0.2 : 0.3), qb.y + s * (under ? 0.7 : 0.9), { k: under ? 0.7 : 0.6, arrive: false });
};

/** The back on play-action: run the fake through the mesh for 1.2 s, then run his route or protect. */
export const fakeBack: Brain = (rb, w) => {
  const fs = (w.shared.fakeSign as number) ?? 1, qb = qbOf(w);
  if (w.t < 1.2 && !w.carrier && w.ball.mode !== 'air') {
    const meshed = rb.mem.meshed === 1 || Math.hypot(rb.x - qb.x, rb.y - qb.y) < 1.2;
    if (meshed) rb.mem.meshed = 1;
    if (meshed) go(rb, w, 0.5, w.losY + (w.shared.fakeAim as number), { arrive: false, k: 0.8 });
    else go(rb, w, qb.x + 0.2, qb.y + fs * 0.8, { arrive: false, k: 0.8 });
    return;
  }
  const next = (w.shared.fakeAfter as Brain | undefined);
  next?.(rb, w);
};
