import type { Actor } from '../actors.js';
import { opposed } from '../checks.js';
import type { Brain, World } from '../engine.js';
import { foulCheck } from '../game/penalties.js';
import { effective } from '../ratings.js';
import { chase, go, slow } from './common.js';

/** Former offense after a turnover: run the new ball carrier down. */
export const pursuit: Brain = (self, w) => { const c = w.carrier; if (c && c.side !== self.side) chase(self, w, c, 1); else go(self, w, w.ball.x, w.ball.y, { k: 0.8 }); };

/** Convoy man-picking: a pursuer another blocker has taken costs this much extra; keeping your own man is this much cheaper. */
export const CONVOY_TAKEN = 8, CONVOY_KEEP = 3, CONVOY_RANGE = 50;
/**
 * The defense after a turnover, and the return team after a catch: each blocker takes a man — the nearest pursuer nobody else has,
 * weighted toward the ones nearer the ball — and sets up between him and the returner. A screen that lands is a run-block contest;
 * a won contest slows the pursuer (no block bookkeeping: the plan B block system assumes offensive blockers).
 */
export const returnConvoy: Brain = (self, w) => {
  const c = w.carrier; if (!c || c.side !== self.side) { go(self, w, w.ball.x, w.ball.y, { k: 0.7 }); return; }
  let best: Actor | undefined, bs = Infinity;
  for (const o of w.actors) {
    if (o.side === self.side) continue;
    const mineNow = self.mem.convoyOn === o.id;
    if (!mineNow && (o.mem.slowUntil as number ?? 0) > w.t) continue;
    const toBall = Math.hypot(o.x - c.x, o.y - c.y), mine = Math.hypot(o.x - self.x, o.y - self.y);
    if (toBall > CONVOY_RANGE) continue;
    const taken = w.actors.some(a => a !== self && a.side === self.side && a.mem.convoyOn === o.id);
    const s = mine + toBall * 0.4 + (taken ? CONVOY_TAKEN : 0) - (mineNow ? CONVOY_KEEP : 0);
    if (s < bs) { bs = s; best = o; }
  }
  self.mem.convoyOn = best?.id;
  if (!best) { go(self, w, c.x - 2, self.y + (c.y - self.y) * 0.4, { k: 0.7 }); return; }
  // Fit on his path to the ball, a yard in front of him.
  const dx = c.x - best.x, dy = c.y - best.y, d = Math.hypot(dx, dy) || 1, lead = Math.min(1, d / 2);
  go(self, w, best.x + (dx / d) * lead, best.y + (dy / d) * lead, { k: 0.9, arrive: false });
  if (Math.hypot(self.x - best.x, self.y - best.y) < 1.15 && (self.mem.screenAt as number ?? -9) < w.t - 0.8) {
    self.mem.screenAt = w.t;
    const m = opposed(w.rng, effective(self, 'runBlock', { tags: [...w.tags, 'runBlock'] }), effective(best, 'blockShedding', { tags: [...w.tags, 'runDefense'] }), 10);
    if (m > 0) slow(best, w, 0.5 + 0.02 * m, 0.35);
    w.log.add({ kind: 'runBlock', actors: [self.id, best.id], inputs: { margin: Math.round(m) }, margin: m, ok: m > 0, outcome: m > 0 ? 'return block lands' : 'return block slips off' });
    // Engaging from behind the pursuer (his back to the blocker) risks a block in the back.
    if (m > 0 && (self.x - best.x) * best.vx + (self.y - best.y) * best.vy < 0) foulCheck(w, 'blockInBack', self, 0.08);
  }
};

/** Possession changes hands mid-play: `carrier` (a defender) now has the ball and everyone switches jobs. */
export function startReturn(w: World, carrier: Actor, kind: 'interception' | 'fumble'): void {
  w.shared.turnoverKind = kind;
  w.carrier = carrier; w.ball.mode = 'held'; w.ball.holder = carrier; w.scramble = false;
  carrier.mem.since = w.t; carrier.mem.head = Math.PI; carrier.mem.aim = undefined; carrier.mem.wrap = undefined;
  for (const b of w.blocks) b.done = true;
  for (const a of w.actors) {
    if (a === carrier) continue;
    a.mem.wrapping = undefined;
    w.brains.set(a.id, a.side === carrier.side ? returnConvoy : pursuit);
  }
}
