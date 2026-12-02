import { DT } from './constants.js';

export interface Body { x: number; y: number; vx: number; vy: number }
export interface Limits { vmax: number; amax: number }
export interface SteerOpts { k?: number; cap?: number; arrive?: boolean }

export function limitsFor(speed: number, acceleration: number, agility: number): Limits {
  return { vmax: 4.9 + 0.047 * speed, amax: (4.4 + 0.058 * acceleration) * (0.92 + agility / 1250) };
}

/** Accelerate toward a target within speed and acceleration limits. Mutates velocity only. */
export function steer(b: Body, lim: Limits, tx: number, ty: number, o: SteerOpts = {}): void {
  let v = lim.vmax * (o.k ?? 1);
  if (o.cap !== undefined) v = Math.min(v, o.cap);
  const dx = tx - b.x, dy = ty - b.y, d = Math.hypot(dx, dy);
  if (o.arrive !== false) v = Math.min(v, Math.sqrt(2 * lim.amax * 0.75 * d), d * 5);
  const wx = d > 0.03 ? (dx / d) * v : 0, wy = d > 0.03 ? (dy / d) * v : 0;
  let ax = wx - b.vx, ay = wy - b.vy;
  const braking = Math.hypot(wx, wy) < Math.hypot(b.vx, b.vy);
  const limit = lim.amax * (braking ? 1.5 : 1) * DT, a = Math.hypot(ax, ay);
  if (a > limit) { ax *= limit / a; ay *= limit / a; }
  b.vx += ax; b.vy += ay;
  const s = Math.hypot(b.vx, b.vy), top = Math.max(lim.vmax, 0);
  if (s > top) { b.vx *= top / s; b.vy *= top / s; }
}

export function integrate(b: Body): void { b.x += b.vx * DT; b.y += b.vy * DT; }

/** Where a chaser can meet a target moving at constant velocity. */
export function interceptPoint(chaser: Body, lim: Limits, target: Body, maxT = 2.2): { x: number; y: number; t: number } {
  let t = Math.hypot(target.x - chaser.x, target.y - chaser.y) / lim.vmax;
  for (let i = 0; i < 4; i++) t = Math.hypot(target.x + target.vx * t - chaser.x, target.y + target.vy * t - chaser.y) / lim.vmax;
  t = Math.min(t, maxT);
  return { x: target.x + target.vx * t, y: target.y + target.vy * t, t };
}
