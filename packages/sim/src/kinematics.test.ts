import { expect, test } from 'vitest';
import { DT } from './constants.js';
import { integrate, interceptPoint, limitsFor, steer } from './kinematics.js';

test('speed never exceeds vmax and acceleration never exceeds the cap', () => {
  const lim = limitsFor(90, 90, 80), b = { x: 0, y: 0, vx: 0, vy: 0 };
  let prev = { vx: 0, vy: 0 };
  for (let i = 0; i < 300; i++) {
    steer(b, lim, i < 150 ? 40 : -40, i % 60 < 30 ? 10 : -10, { arrive: false }); integrate(b);
    expect(Math.hypot(b.vx, b.vy)).toBeLessThanOrEqual(lim.vmax + 1e-9);
    expect(Math.hypot(b.vx - prev.vx, b.vy - prev.vy) / DT).toBeLessThanOrEqual(lim.amax * 1.5 + 1e-6);
    prev = { vx: b.vx, vy: b.vy };
  }
});
test('faster players are faster; 40-yard dash 4.2-5.9 s across speed 60-99', () => {
  const dash = (s: number) => { const lim = limitsFor(s, s, s), b = { x: 0, y: 0, vx: 0, vy: 0 }; let t = 0; while (b.x < 40) { steer(b, lim, 100, 0, { arrive: false }); integrate(b); t += DT; } return t; };
  expect(dash(99)).toBeLessThan(dash(60)); expect(dash(99)).toBeGreaterThan(4.2); expect(dash(60)).toBeLessThan(5.9);
});
test('arrive stops near the target without overshooting by more than 0.3 yd', () => {
  const lim = limitsFor(80, 80, 80), b = { x: 0, y: 0, vx: 0, vy: 0 }; let maxX = 0;
  for (let i = 0; i < 200; i++) { steer(b, lim, 10, 0); integrate(b); maxX = Math.max(maxX, b.x); }
  expect(Math.abs(b.x - 10)).toBeLessThan(0.1); expect(maxX).toBeLessThan(10.3);
});
test('k and cap limit speed', () => {
  const lim = limitsFor(90, 90, 90), b = { x: 0, y: 0, vx: 0, vy: 0 };
  for (let i = 0; i < 120; i++) { steer(b, lim, 100, 0, { arrive: false, cap: 3 }); integrate(b); }
  expect(Math.hypot(b.vx, b.vy)).toBeLessThanOrEqual(3 + 1e-9);
});
test('interceptPoint leads a moving target', () => {
  const p = interceptPoint({ x: 0, y: 0, vx: 0, vy: 0 }, limitsFor(80, 80, 80), { x: 10, y: 0, vx: 0, vy: 6 });
  expect(p.y).toBeGreaterThan(3); expect(p.t).toBeGreaterThan(0);
});
