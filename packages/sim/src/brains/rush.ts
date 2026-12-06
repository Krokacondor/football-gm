import { clamp } from '../checks.js';
import { blockOn, type Brain, type World } from '../engine.js';
import type { Actor } from '../actors.js';
import { effective } from '../ratings.js';
import { ballThreat, chase, go, qbOf, sideOf } from './common.js';

/** An engaged defender being moved by a run block, leaning toward the ball. Returns true when it handled movement. */
export function drivenByBlock(self: Actor, w: World): boolean {
  const b = blockOn(w, self);
  if (!b || b.kind === 'pass') return false;
  const c = ballThreat(w), L = Math.hypot(c.x - self.x, c.y - self.y) || 1, dir = b.dir ?? [1, 0];
  go(self, w, self.x + dir[0] * b.drive + ((c.x - self.x) / L) * 0.2, self.y + dir[1] * b.drive + ((c.y - self.y) / L) * 0.45, { cap: Math.abs(b.drive) + 0.7, arrive: false });
  return true;
}

/** How fast a rusher still engaged in a block can go after a scrambling QB or a runner (share of his speed). */
export const ENGAGED_CHASE = 0.35;
export const passRush: Brain = (self, w) => {
  const qb = qbOf(w);
  if (w.t < (self.mem.getOff as number ?? 0.12)) return;
  // Still engaged when the QB takes off, he fights the block at a fraction of his speed (plan E task 8: rushers dragged their blockers along at
  // full speed and ran scrambling QBs down in the pocket).
  if (w.carrier && (w.carrier !== qb || w.scramble)) { chase(self, w, w.carrier, blockOn(w, self) ? ENGAGED_CHASE : 0.95); return; }
  if (w.ball.mode === 'air') { go(self, w, self.x + self.vx * 0.3, self.y + self.vy * 0.3, { k: 0.5 }); return; }
  // An unblocked end who bit on a boot's run fake squeezes down the line first.
  if (w.t < (self.mem.biteUntil as number ?? 0)) { go(self, w, 0.5, w.losY + ((w.shared.fakeAim as number) ?? 0) * 0.3, { k: 0.9, arrive: false }); return; }
  const b = w.blocks.find(x => x.target === self.slot && !x.done && x.kind === 'pass' && x.engagedAt !== undefined);
  const s = sideOf(self.y, w.losY), edge = Math.abs(self.y - w.losY) > 2.8;
  if (b) { go(self, w, qb.x - (edge ? 0.6 : 0), qb.y + (edge ? s * 1.6 : 0), { cap: b.push + (edge ? 1.25 : 0.25), arrive: false }); return; }
  const assigned = w.blocks.some(x => x.target === self.slot && !x.done && x.kind === 'pass');
  if (self.mem.free || !assigned) { chase(self, w, qb, 0.95); return; }
  if (edge) go(self, w, -4, w.losY + s * 5.1, { k: 0.85, arrive: false });
  else go(self, w, -2.6, w.losY + (self.y - w.losY) * 0.9, { k: 0.85, arrive: false });
};

export const DRAW_RUSH_X = -1.6, DRAW_RUSH_WIDE = 1.0;
/** Draws show pass first: run reads come later. */
export const isDraw = (w: World): boolean => w.play?.run?.concept === 'draw' || w.play?.run?.concept === 'qbDraw';

/** Down linemen on run plays: attack, read, then pursue the ball. */
export const runFit: Brain = (self, w) => {
  if (drivenByBlock(self, w)) return;
  if (self.mem.readAt === undefined) self.mem.readAt = clamp(0.62 - effective(self, 'runRecognition', { tags: w.tags }) * 0.003 + w.rng.normal(0, 0.09), 0.2, 0.9) + 0.3 + (isDraw(w) ? 0.5 : 0);
  const c = ballThreat(w);
  // A draw shows pass, so before the read the line rushes upfield and wide, as on a pass, opening the lane the draw runs through (plan E task 9).
  if (w.t < (self.mem.readAt as number) || !c) { if (isDraw(w)) go(self, w, DRAW_RUSH_X, w.losY + (self.y - w.losY) * DRAW_RUSH_WIDE, { k: 0.85, arrive: false }); else go(self, w, -1.2, w.losY + (self.y - w.losY) * 0.95, { k: 0.8, arrive: false }); return; }
  chase(self, w, c, 0.95);
};
