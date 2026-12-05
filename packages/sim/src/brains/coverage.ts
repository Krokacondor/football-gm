import { clamp, opposed } from '../checks.js';
import { HALF_WIDTH } from '../constants.js';
import { past, type Brain, type World } from '../engine.js';
import type { Actor } from '../actors.js';
import { effective } from '../ratings.js';
import { assignCoverage, isDeep, LANDMARKS, type CoverAssignment } from '../rules/coverage.js';
import { ELIGIBLE, type Alignment } from '../playbook/align.js';
import type { Front } from '../playbook/schema.js';
import { chase, go, qbOf } from './common.js';
import { drivenByBlock, isDraw } from './rush.js';

/** Assign coverage for the snap and give each defender a reaction time. */
/** How long coverage stays with its men while a scrambling QB is still behind the line (s). */
export const SCRAMBLE_HOLD = 1.2;
export function prepareCoverage(w: World): void {
  w.shared.cover = assignCoverage(w.call!, w.shared.front as Front, w.shared.defAlign as Alignment[], w.shared.offAlign as Alignment[], w.shared.ranks as Record<string, string>, w.losY);
  const alert = w.shared.alert as Alert | undefined;
  for (const d of w.actors.filter(a => a.side === 'D')) {
    const c = (w.shared.cover as Record<string, CoverAssignment>)[d.slot];
    const cov = effective(d, c?.kind === 'man' ? 'manCoverage' : 'zoneCoverage', { tags: w.tags });
    d.mem.react = clamp(0.36 - cov * 0.002 + w.rng.normal(0, 0.03), 0.12, 0.5);
    const role = (w.shared.front as Front).slots.find(s => s.slot === d.slot)?.role;
    // Seconds after the snap a defender recognises a run: linebackers fast, box safeties next, deep defenders last.
    const rr = effective(d, 'runRecognition', { tags: [...w.tags, 'runDefense'] });
    const box = d.x < 10.5, base = role === 'LB' || role === 'EDGE' ? 1.25 : box ? 1.7 : DEEP_RUN_READ;
    if (w.play?.playAction && (role === 'LB' || (role === 'S' && d.x <= 9)) && c?.kind !== 'rush') readFake(w, d);
    d.mem.runRead = clamp(base - 0.006 * rr + w.rng.normal(0, 0.15), 0.45, 2.6) + (isDraw(w) ? 0.5 : 0);
    if (alert) alertEffect(d, alert);
  }
}
/** Seconds (before the rating term) for a deep defender to recognise a run (plan E). */
export const DEEP_RUN_READ = 1.6;
type Alert = { kind: 'run' | 'pass' | 'screen'; correct: boolean };
/** A pre-snap alert moves every defender's reads: earlier when it was right, later when it was wrong. */
function alertEffect(d: Actor, a: Alert): void {
  const rr = d.mem.runRead as number, re = d.mem.react as number;
  if (a.correct) {
    if (a.kind === 'run') d.mem.runRead = Math.max(0.3, rr - 0.35);
    else if (a.kind === 'pass') d.mem.react = Math.max(0.08, re - 0.05);
    else { d.mem.react = Math.max(0.08, re - 0.08); d.mem.runRead = Math.max(0.3, rr - 0.2); }
  } else d.mem.runRead = rr + (a.kind === 'run' ? 0.25 : 0.2);
}
/** Second-level defenders read play-action once at the snap: recognition vs the fake's quality (QB and back awareness). */
export function readFake(w: World, d: Actor): void {
  const qb = qbOf(w), rb = w.byId.get('O:RB') ?? w.byId.get('O:FB') ?? qb, ctx = { tags: w.tags };
  const quality = (effective(qb, 'awareness', ctx) + effective(rb, 'awareness', ctx)) / 2;
  const alert = w.shared.alert as Alert | undefined, help = alert?.kind === 'pass' && alert.correct ? 10 : 0, fooled = alert?.kind === 'run' && !alert.correct ? 0.2 : 0;
  const m = opposed(w.rng, effective(d, 'playRecognition', ctx) + help, quality, 10), bit = m < 0;
  if (bit) d.mem.biteUntil = clamp(0.35 + 0.25 * (-m / 10), 0.35, 1.1) + fooled;
  w.log.add({ kind: 'read', actors: [d.id, qb.id], inputs: { margin: Math.round(m) }, margin: m, ok: !bit, outcome: bit ? `${d.slot} bites on the fake` : `${d.slot} reads the fake` });
}
const lagOf = (d: Actor, w: World) => (d.mem.react as number ?? 0.25) + ((d.mem.foolUntil as number ?? 0) > w.t ? (d.mem.foolBy as number ?? 0) : 0);

/** Shared reactions: break on a thrown ball, chase a ball carrier once seen. Returns true when handled. */
export function reactToBall(self: Actor, w: World, manDb: boolean): boolean {
  if (drivenByBlock(self, w)) return true;
  const f = w.ball.flight;
  if (w.ball.mode === 'air' && f && w.t > f.t0 + (self.mem.react as number ?? 0.25)) {
    // Breaking on the ball, but no more than a yard out of bounds (plan E).
    const ty = clamp(f.toY, -HALF_WIDTH, HALF_WIDTH), L = Math.hypot(self.x - f.toX, self.y - ty);
    go(self, w, f.toX, ty, { arrive: L < 1 || ty !== f.toY, k: L < 14 ? 1 : 0.6 }); return true;
  }
  if (w.t < (self.mem.biteUntil as number ?? 0) && !w.carrier) {
    go(self, w, 1.5, w.losY + ((w.shared.fakeAim as number) ?? 0), { k: 0.85, arrive: false }); return true;
  }
  const c = w.carrier, qb = qbOf(w);
  if (c && (c !== qb || w.scramble)) {
    // A scrambling QB behind the line can still throw: coverage stays on its men until he crosses, comes close, or runs SCRAMBLE_HOLD s
    // (plan E task 8: defenders broke on him at once and scrambles gained nothing).
    let seen = (c.mem.since as number ?? 0) + 0.22 + (manDb && w.scramble ? 0.45 : 0);
    if (w.scramble && c.x < -0.5) seen = Math.max(seen, (c.mem.since as number ?? 0) + SCRAMBLE_HOLD);
    if (w.play?.kind === 'run') seen = Math.max(seen, self.mem.runRead as number ?? 0);
    if (w.t > seen || Math.hypot(c.x - self.x, c.y - self.y) < 4) {
      if (self.slot === 'FS' && c.x < self.x - 9) { go(self, w, Math.max(self.x - 1.2, c.x + 8), c.y * 0.8, { k: 0.7 }); return true; }
      chase(self, w, c); return true;
    }
  }
  return false;
}

export const manCover: Brain = (self, w) => {
  if (reactToBall(self, w, true)) return;
  const c = (w.shared.cover as Record<string, CoverAssignment>)[self.slot];
  if (!c || c.kind !== 'man') return;
  const r = w.byId.get(`O:${c.target}`)!, lag = lagOf(self, w), q = past(w, r, lag);
  const h = { x: q.x + q.vx * lag, y: q.y + q.vy * lag, vx: q.vx, vy: q.vy };
  const back = c.target === 'RB' || c.target === 'FB';
  if (back) {
    if (w.t < 0.9) { go(self, w, self.x, self.y + (h.y - self.y) * 0.2, { k: 0.5 }); return; }
    go(self, w, Math.max(h.x + 1.6, 2.2), h.y + h.vy * 0.3 + 0.4, { k: 0.95 }); return;
  }
  const cushion = clamp(6 - Math.max(0, h.x) * 0.55, 0.5, 6), inside = h.y - w.losY < 0 ? 0.8 : -0.8;
  const turned = h.x > self.x - 2.2 || h.x > 9;
  go(self, w, h.x + (turned ? h.vx * 0.25 + 0.3 : cushion + h.vx * 0.45), h.y + h.vy * 0.2 + inside * (turned ? 0.6 : 1), { k: turned ? 1 : 0.88, arrive: !turned });
};

export const zoneCover: Brain = (self, w) => {
  if (reactToBall(self, w, false)) return;
  const c = (w.shared.cover as Record<string, CoverAssignment>)[self.slot];
  if (!c || c.kind !== 'zone') { if (c?.kind === 'robber') robber(self, w); return; }
  const lm = LANDMARKS[c.landmark], cy = w.losY * 0.5 + lm.y;
  const recv = w.actors.filter(a => a.side === 'O' && (ELIGIBLE as readonly string[]).includes(a.slot));
  if (isDeep(c.landmark)) {
    const threats = recv.filter(r => r.y - w.losY * 0.5 >= lm.lo! && r.y - w.losY * 0.5 <= lm.hi! && r.x > 5).sort((a, b) => b.x - a.x).slice(0, 2);
    let x = lm.x, y = cy;
    if (threats.length) {
      // Stay deeper than the deepest threat; with two vertical threats, split them until the ball tells you which.
      const lag = lagOf(self, w), qs = threats.map(t => past(w, t, lag));
      x = Math.max(lm.x - 4, ...qs.map(q => q.x + q.vx * (lag + 0.4) + 3));
      const ty = qs.length === 2 && Math.abs(qs[0].x - qs[1].x) < 6 ? (qs[0].y + qs[1].y) / 2 : qs[0].y + qs[0].vy * lag;
      y = cy * 0.45 + ty * 0.55;
    }
    go(self, w, x, y, { k: w.t < 0.5 ? 0.75 : 1 }); return;
  }
  const reach = 9;
  let x = lm.x, y = cy, best: Actor | undefined, bd = reach;
  for (const r of recv) { const d = Math.hypot(r.x - lm.x, r.y - cy); if (r.x > -0.5 && d < bd) { bd = d; best = r; } }
  if (best && w.t > 0.8) { const lag = lagOf(self, w), q = past(w, best, lag), wt = clamp(1 - bd / reach, 0, 0.8); x = lm.x * (1 - wt) + (q.x + 0.8) * wt; y = cy * (1 - wt) + q.y * wt; }
  go(self, w, x, y, { k: 0.8 });
};

export const robber: Brain = (self, w) => {
  if (reactToBall(self, w, false)) return;
  const qb = qbOf(w);
  go(self, w, qb.x > -5 ? 5 : 8.5, clamp(qb.y * 0.6 + w.losY * 0.4, w.losY - 4, w.losY + 4), { k: 0.6 });
};
/** Mirror the quarterback's lateral position 5–7 yd off the ball; a scramble or a thrown ball takes over through reactToBall. */
export const spy: Brain = (self, w) => {
  if (reactToBall(self, w, false)) return;
  const qb = qbOf(w);
  go(self, w, clamp(6 + qb.x * 0.2, 5, 7), qb.y + qb.vy * 0.2, { k: 0.8 });
};
