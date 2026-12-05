import type { Actor } from '../actors.js';
import type { Brain, World } from '../engine.js';
import { opposed } from '../checks.js';
import { chase, go, slow } from '../brains/common.js';
import { effective } from '../ratings.js';
import { returnConvoy } from '../brains/returns.js';

/** Shared kick state on w.shared.kick. */
export interface KickState {
  kickT: number; launched: boolean; landed: boolean; land?: { x: number; y: number }; catcher?: string; scheme?: string; kind: string;
  /** When the coverage releases: at the landing (kickoffs: the set line holds) or at the kick (punts). */
  cover?: 'kick' | 'land';
  /** Punts: the returner lets a ball landing inside his 10 bounce. */
  letBounce?: boolean;
}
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
  if (!(k.cover === 'kick' ? k.launched : k.landed)) return;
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
  if (k.letBounce && k.land) { go(self, w, Math.min(self.x, k.land.x - 7), self.y, { k: 0.6 }); return; }
  if (k.land) go(self, w, k.land.x - 4, k.land.y + (self.y > k.land.y ? 4 : -4), { k: 0.6 });
};

/** NFL 6-3 (2025 kickoff): setup-zone receivers keep both feet down until the ball touches the ground or a player in the landing zone.
 *  On a declared onside kick (6-6) the hands team may move once it is kicked. */
export const setupZoneReleased = (k: KickState): boolean => (k.kind === 'onside' && k.scheme === 'hands' ? k.launched : k.landed);
/** Return-team blockers: hold until the ball lands or is caught; then take a man in the coverage (wall schemes set up on their side). */
export const returnBlocker: Brain = (self, w) => {
  const k = ks(w);
  if (!setupZoneReleased(k)) return;
  if (w.carrier && w.carrier.side === self.side) { returnConvoy(self, w); return; }
  if (w.ball.mode === 'loose') { go(self, w, w.ball.x, w.ball.y, { arrive: false }); return; }
  if (k.scheme === 'hands') { const L = k.land ?? { x: 12, y: 0 }; go(self, w, L.x, L.y + ((self.mem.laneY as number) ?? 0) * 0.3, { arrive: false }); return; }
  const side = k.scheme === 'left' ? -1 : k.scheme === 'right' ? 1 : 0, L = k.land ?? { x: self.x + 10, y: 0 };
  const wallY = k.scheme === 'wall' ? L.y + 8 * Math.sign((self.mem.laneY as number) || 1) : L.y + side * 6 + ((self.mem.laneY as number) ?? 0) * 0.35;
  go(self, w, L.x - 14, wallY, { k: 0.8 });
};

/** Onside hands team front line: attack the ball. */
export const toBall = (self: Actor, w: World) => go(self, w, w.ball.x, w.ball.y, { arrive: false });

// ---- Punts -------------------------------------------------------------------------------------------------------------

/** The punter: wait for the snap, take his steps (about 2 yd), kick; then trail the coverage as the last line. */
export const punter: Brain = (self, w) => {
  const k = ks(w);
  if (k.launched) { kicker(self, w); return; }
  const x0 = self.mem.x0 as number ?? (self.mem.x0 = self.x);
  if (w.ball.holder === self) go(self, w, x0 + 2, w.losY, { arrive: true, k: 0.35 }); else go(self, w, x0, w.losY, { arrive: true });
};

const rushersOf = (w: World) => w.actors.filter(a => a.side === 'D' && a.mem.rush);
const pp = (w: World) => w.actors.find(a => a.side === 'O' && a.slot === 'P')!;
/** Where the ball is kicked from: the hold spot on a field goal, two yards in front of the punter on a punt. */
const kickPoint = (w: World): { x: number; y: number } => (w.shared.kickPoint as { x: number; y: number } | undefined) ?? { x: pp(w).x + 2, y: pp(w).y };

/** Punt protection: at the snap each rusher is picked up by the shield man nearest his gap, inside out; the personal protector takes
 *  whoever is left. A protector fits between his man and the punt point; each fit is a pass-block contest (won: the rusher is stood up;
 *  lost: he slips by). After the kick, cover. */
export function assignProtection(w: World): void {
  const shield = w.actors.filter(a => a.side === 'O' && (a.slot === 'LS' || /^[WL]\d/.test(a.slot))), free = new Set(shield);
  const rushers = rushersOf(w).sort((a, b) => Math.abs(a.y - w.losY) - Math.abs(b.y - w.losY));
  for (const r of rushers) {
    const p = [...free].sort((a, b) => Math.abs(a.y - r.y) - Math.abs(b.y - r.y))[0] ?? w.actors.find(a => a.side === 'O' && a.slot === 'PP' && !a.mem.on);
    if (!p) continue;
    p.mem.on = r.id; free.delete(p);
  }
}
export const protector: Brain = (self, w) => {
  const k = ks(w);
  if (k.launched) { coverage(self, w); return; }
  const x0 = self.mem.x0 as number ?? (self.mem.x0 = self.x), lane = (self.mem.laneY as number) ?? self.y;
  const mine = self.mem.on ? w.byId.get(self.mem.on as string) : undefined;
  if (!mine) { go(self, w, x0 - (self.slot === 'PP' ? 0 : 1), lane, { arrive: true, k: 0.5 }); return; }
  const K = kickPoint(w), d = Math.hypot(K.x - mine.x, K.y - mine.y) || 1;
  go(self, w, mine.x + (K.x - mine.x) / d * 0.8, mine.y + (K.y - mine.y) / d * 0.8, { arrive: true });
  const dm = Math.hypot(self.x - mine.x, self.y - mine.y);
  // The fit happens at contact, or as the rusher goes by (a late hand on him, at a disadvantage).
  if (self.mem.fit === undefined && (dm < 1.4 || (mine.x < self.x && dm < 3))) {
    // One decisive fit per rep (a shield only has to hold about two seconds). Special-teamers are mostly linebackers and tight
    // ends: size and strength count as much as pass-block technique.
    const ctx = { tags: w.tags }, blk = (effective(self, 'passBlockPower', ctx) + effective(self, 'passBlockFinesse', ctx)) / 4 + effective(self, 'strength', ctx) / 2;
    const rsh = Math.max(effective(mine, 'powerRush', ctx), effective(mine, 'finesseRush', ctx)) / 2 + effective(mine, 'speed', ctx) / 2;
    const m = opposed(w.rng, blk + 32 - (dm < 1.4 ? 0 : 12), rsh, 12);
    self.mem.fit = m;
    if (m > 0) { slow(mine, w, 1.6, 0.12); mine.vx *= 0.1; mine.vy *= 0.1; } else slow(self, w, 0.5, 0.3);
    w.log.add({ kind: 'passBlock', actors: [self.id, mine.id], inputs: { margin: Math.round(m) }, margin: m, ok: m > 0, outcome: m > 0 ? 'punt protection holds' : 'rusher beats the shield' });
  }
};

/** Gunners: release down the sideline lane at the snap; each jammer gets one press contest (release vs press) that can knock him off his path. */
export const gunner: Brain = (self, w) => {
  const k = ks(w);
  for (const j of w.actors) {
    if (j.side === self.side || !j.mem.jam || j.mem.jam !== self.id || j.mem.pressed) continue;
    if (Math.hypot(j.x - self.x, j.y - self.y) > 1.3) continue;
    j.mem.pressed = true;
    const ctx = { tags: w.tags }, m = opposed(w.rng, effective(self, 'routeRelease', ctx) + 0.3 * (effective(self, 'speed', ctx) - 70), effective(j, 'press', ctx), 12);
    if (m < 0) slow(self, w, 0.35 + 0.025 * -m, 0.3);
    w.log.add({ kind: 'release', actors: [self.id, j.id], inputs: { margin: Math.round(m) }, margin: m, ok: m >= 0, outcome: m >= 0 ? 'gunner beats the jam' : 'jammer rides the gunner' });
  }
  if (k.landed || w.carrier || w.ball.mode === 'loose') { coverage(self, w); return; }
  const L = k.land ?? { x: 42, y: 0 }, lane = (self.mem.laneY as number) ?? self.y;
  go(self, w, L.x, L.y + (lane - L.y) * Math.min(1, Math.max(0.15, (L.x - self.x) / 40)), { arrive: false });
};

/** Jammers: ride the gunner's downfield shoulder; once the ball is caught, block for the return. */
export const jammer: Brain = (self, w) => {
  if (w.carrier && w.carrier.side === self.side) { returnBlocker(self, w); return; }
  const g = w.byId.get(self.mem.jam as string);
  if (!g) { returnBlocker(self, w); return; }
  go(self, w, g.x + 1.4, g.y + Math.sign((self.mem.laneY as number) - g.y || 1) * 0.6, { arrive: false });
};

/** Front six (and the inside jammers on a block): rush the punt point on a block, hold the line until the kick on a safe, otherwise jolt and peel back to set the return. */
export const puntRusher: Brain = (self, w) => {
  const k = ks(w), x0 = self.mem.x0 as number ?? (self.mem.x0 = self.x), lane = (self.mem.laneY as number) ?? self.y;
  if (k.launched) { returnBlocker(self, w); return; }
  const P = pp(w);
  if (k.scheme === 'block') { go(self, w, P.x + 2, P.y + (self.y - P.y) * 0.15, { arrive: false }); return; }
  if (k.scheme === 'safe') { go(self, w, x0, lane, { arrive: true }); return; }
  // A return: the rushers jolt the shield, everyone peels back to set up the return.
  if (self.mem.rush && w.t < 0.9) { go(self, w, P.x + 2, P.y + (self.y - P.y) * 0.3, { arrive: false }); return; }
  if (w.t < 0.5) { go(self, w, x0, lane, { arrive: true }); return; }
  go(self, w, x0 + 12, lane * 1.6, { k: 0.8 });
};

// ---- Field goals and extra points ----------------------------------------------------------------------------------------

/** Holder: kneel at the spot and take the snap. */
export const holder: Brain = (self, w) => { const K = kickPoint(w); go(self, w, K.x, K.y, { arrive: true, k: 0.5 }); };
/** Field-goal kicker: time the approach to the hold. */
export const fgKicker: Brain = (self, w) => {
  const k = ks(w), K = kickPoint(w);
  if (k.launched) { const c = w.carrier; if (c && c.side !== self.side) chase(self, w, c, 0.9); else go(self, w, self.x, self.y, { arrive: true }); return; }
  if (w.t < k.kickT - 0.6) return;
  go(self, w, K.x - 0.4, K.y - 0.4, { arrive: true, k: 0.6 });
};
/** Field-goal block: the line and edges rush the kick point; the two backs wait for a block or a short kick. */
export const fgRusher: Brain = (self, w) => {
  const k = ks(w);
  if (!k.launched && self.mem.rush) { const K = kickPoint(w); go(self, w, K.x + 1.5, K.y + (self.y - K.y) * 0.2, { arrive: false }); return; }
  if (w.ball.mode === 'loose') { go(self, w, w.ball.x, w.ball.y, { arrive: false }); return; }
  go(self, w, self.x, self.y, { arrive: true });
};
/** Field-goal unit after the kick: hold still unless the ball comes loose. */
export const fgLine: Brain = (self, w) => { if (!ks(w).launched) { protector(self, w); return; } if (w.ball.mode === 'loose') go(self, w, w.ball.x, w.ball.y, { arrive: false }); else go(self, w, self.x, self.y, { arrive: true }); };
