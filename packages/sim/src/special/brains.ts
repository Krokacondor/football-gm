import type { Actor } from '../actors.js';
import type { Brain, World } from '../engine.js';
import { chase, go } from '../brains/common.js';
import { returnConvoy } from '../brains/returns.js';

/** Shared kick state on w.shared.kick. */
export interface KickState { kickT: number; launched: boolean; landed: boolean; land?: { x: number; y: number }; catcher?: string; scheme?: string; kind: string }
export const ks = (w: World): KickState => w.shared.kick as KickState;

/** Kicker: approach and kick at kickT, then trail the coverage as the last line. */
export const kicker: Brain = (self, w) => {
  const k = ks(w);
  if (!k.launched) { go(self, w, -0.3, w.losY, { arrive: true, k: 0.9 }); return; }
  const c = w.carrier;
  if (c && c.side !== self.side) { if (Math.hypot(c.x - self.x, c.y - self.y) < 12) chase(self, w, c, 0.9); else go(self, w, c.x - 12, c.y * 0.6, { k: 0.6 }); return; }
  go(self, w, (k.land?.x ?? 30) - 15, w.losY, { k: 0.5 });
};

/** Coverage: hold the set line until the ball lands or is touched, then run a lane at the ball and break down on the carrier. */
export const coverage: Brain = (self, w) => {
  const k = ks(w);
  if (!k.landed) return;
  const c = w.carrier, target = c && c.side !== self.side ? c : null;
  if (w.ball.mode === 'loose') { go(self, w, w.ball.x, w.ball.y, { arrive: false }); return; }
  if (!target) { go(self, w, k.land?.x ?? self.x + 10, self.y * 0.85 + (k.land?.y ?? 0) * 0.15, { arrive: false }); return; }
  const d = Math.hypot(target.x - self.x, target.y - self.y);
  if (d < 9) { chase(self, w, target, 1); return; }
  // Stay in your lane on the way down: aim at the carrier, offset toward your starting side.
  const lane = (self.mem.laneY as number) ?? self.y;
  go(self, w, target.x, target.y + (lane - target.y) * Math.min(0.6, d / 40), { arrive: false });
};

/** Returner: field the ball at its landing point (the one nearer it goes; the other leads). After the catch the carrier brain runs. */
export const returner: Brain = (self, w) => {
  const k = ks(w);
  if (k.catcher === self.id && k.land && !k.landed) { go(self, w, k.land.x, k.land.y, { arrive: true }); return; }
  if (w.carrier && w.carrier.side === self.side) { returnConvoy(self, w); return; }
  if (w.ball.mode === 'loose') { go(self, w, w.ball.x, w.ball.y, { arrive: false }); return; }
  if (k.land) go(self, w, k.land.x - 4, k.land.y + (self.y > k.land.y ? 4 : -4), { k: 0.6 });
};

/** Return-team blockers: after the kick, drop to form the wall on the scheme side; after the catch, screen for the returner. */
export const returnBlocker: Brain = (self, w) => {
  const k = ks(w);
  if (!k.launched) return;
  if (w.carrier && w.carrier.side === self.side) { returnConvoy(self, w); return; }
  if (w.ball.mode === 'loose') { go(self, w, w.ball.x, w.ball.y, { arrive: false }); return; }
  if (k.scheme === 'hands') { const L = k.land ?? { x: 12, y: 0 }; go(self, w, L.x, L.y + ((self.mem.laneY as number) ?? 0) * 0.3, { arrive: false }); return; }
  const side = k.scheme === 'left' ? -1 : k.scheme === 'right' ? 1 : 0, L = k.land ?? { x: self.x + 10, y: 0 };
  const wallY = k.scheme === 'wall' ? L.y + 8 * Math.sign((self.mem.laneY as number) || 1) : L.y + side * 6 + ((self.mem.laneY as number) ?? 0) * 0.35;
  go(self, w, L.x - 14, wallY, { k: 0.8 });
};

/** Onside hands team front line: attack the ball. */
export const toBall = (self: Actor, w: World) => go(self, w, w.ball.x, w.ball.y, { arrive: false });
