import type { Actor } from '../actors.js';
import { opposed } from '../checks.js';
import type { Brain, World } from '../engine.js';
import { foulCheck } from '../game/penalties.js';
import { effective } from '../ratings.js';
import { chase, go, slow } from './common.js';

/** Former offense after a turnover: run the new ball carrier down. */
export const pursuit: Brain = (self, w) => { const c = w.carrier; if (c && c.side !== self.side) chase(self, w, c, 1); else go(self, w, w.ball.x, w.ball.y, { k: 0.8 }); };

/**
 * The defense after a turnover: get between the returner and the nearest pursuer. A screen that lands is a run-block contest;
 * a won contest slows the pursuer (no block bookkeeping: the plan B block system assumes offensive blockers).
 */
export const returnConvoy: Brain = (self, w) => {
  const c = w.carrier; if (!c || c.side !== self.side) { go(self, w, w.ball.x, w.ball.y, { k: 0.7 }); return; }
  let best: Actor | undefined, bs = 9;
  for (const o of w.actors) {
    if (o.side === self.side || (o.mem.slowUntil as number ?? 0) > w.t) continue;
    const toBall = Math.hypot(o.x - c.x, o.y - c.y), mine = Math.hypot(o.x - self.x, o.y - self.y);
    if (toBall > 10 || mine > 7) continue;
    const s = mine + toBall * 0.4; if (s < bs) { bs = s; best = o; }
  }
  if (!best) { go(self, w, c.x - 2, self.y + (c.y - self.y) * 0.4, { k: 0.7 }); return; }
  go(self, w, (best.x + c.x) / 2 * 0.3 + best.x * 0.7, (best.y + c.y) / 2 * 0.3 + best.y * 0.7, { k: 0.9 });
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
