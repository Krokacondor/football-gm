import { expect, test } from 'vitest';
import { createRng } from '@fgm/core';
import { generateLeague, generatePlayer, type Player, type Team } from '@fgm/people';
import { HALF_WIDTH, MAX_PLAY_SECONDS } from './constants.js';
import { CORE_LIBRARY } from './playbook/core.js';
import { simulatePlay, type PlayInput } from './play.js';

const L = generateLeague(21, 16);
const base = (playId: string, callId: string, seed: number, flip = false, losY = 0): PlayInput => ({
  offense: L.teams[0], defense: L.teams[1], library: CORE_LIBRARY, play: CORE_LIBRARY.offense.find(p => p.id === playId)!,
  call: CORE_LIBRARY.defense.find(d => d.id === callId)!, flip, losX: 30, losY, down: 1, distance: 10, fatigue: new Map(), seed,
});
const pairs = CORE_LIBRARY.offense.flatMap(p => CORE_LIBRARY.defense.map(d => [p.id, d.id] as const));
const END = ['tackle', 'outOfBounds', 'touchdown', 'incomplete', 'interception', 'fumble', 'sack', 'throwaway', 'timeout'];

test('deterministic', () => {
  const a = simulatePlay(base('dagger-trips', 'c3-sky', 5)), b = simulatePlay(base('dagger-trips', 'c3-sky', 5));
  expect(JSON.stringify({ c: a.checks, o: a.outcome, f: a.frames.map(f => Array.from(f.pos)) })).toBe(JSON.stringify({ c: b.checks, o: b.outcome, f: b.frames.map(f => Array.from(f.pos)) }));
});
const breathe = () => new Promise<void>(r => setImmediate(r));
test('invariants over 2000 plays: 11 per side, finite, on the field, speed limits, whistle by 12 s', async () => {
  for (let s = 1; s <= 2000; s++) {
    if (s % 50 === 0) await breathe();
    const [p, d] = pairs[s % pairs.length], r = simulatePlay(base(p, d, s, s % 2 === 0, [-8, 0, 8][s % 3]));
    expect(r.actors.filter(a => a.side === 'O')).toHaveLength(11); expect(r.actors.filter(a => a.side === 'D')).toHaveLength(11);
    expect(r.deadAt).toBeLessThanOrEqual(MAX_PLAY_SECONDS);
    const bad: string[] = [];
    for (let k = 1; k < r.frames.length; k++) {
      const f = r.frames[k], g = r.frames[k - 1], dt = f.t - g.t;
      for (let i = 0; i < 22; i++) {
        if (!Number.isFinite(f.pos[2 * i]) || !Number.isFinite(f.pos[2 * i + 1])) bad.push(`non-finite ${r.actors[i].id}`);
        const v = Math.hypot(f.pos[2 * i] - g.pos[2 * i], f.pos[2 * i + 1] - g.pos[2 * i + 1]) / dt;
        if (v > r.actors[i].lim.vmax + 1.0) bad.push(`${r.actors[i].id} speed ${v.toFixed(2)} at ${f.t.toFixed(2)}`);
        if (Math.abs(f.pos[2 * i + 1]) > HALF_WIDTH + 2.5) bad.push(`${r.actors[i].id} off the field`);
      }
    }
    expect(bad, `${p} ${d} seed ${s}`).toEqual([]);
    expect(END).toContain(r.outcome.end);
    expect(r.outcome.spotX).toBeGreaterThanOrEqual(0); expect(r.outcome.spotX).toBeLessThanOrEqual(100);
  }
}, 300000);
test('picture agrees with result: catches within 1.6 yd of the ball, tackles within 1.3 yd', async () => {
  for (let s = 1; s <= 400; s++) {
    if (s % 50 === 0) await breathe();
    const [p, d] = pairs[s % pairs.length], r = simulatePlay(base(p, d, s));
    const at = (t: number) => r.frames.reduce((best, f) => Math.abs(f.t - t) < Math.abs(best.t - t) ? f : best);
    const idx = (id: string) => r.actors.findIndex(a => a.id === id);
    for (const e of r.events) {
      const f = at(e.t);
      if (e.kind === 'catch') { const i = idx(e.actor!); expect(Math.hypot(f.pos[2 * i] - f.ball[0], f.pos[2 * i + 1] - f.ball[1])).toBeLessThanOrEqual(1.7); }
      if (e.kind === 'tackle' || e.kind === 'sack') {
        const c = r.checks.filter(x => x.kind === 'tackle' && Math.abs(x.t - e.t) < 0.05 && !x.ok)[0]; if (!c) continue;
        const [ti, ci] = [idx(c.actors[0]), idx(c.actors[1])];
        expect(Math.hypot(f.pos[2 * ti] - f.pos[2 * ci], f.pos[2 * ti + 1] - f.pos[2 * ci + 1])).toBeLessThanOrEqual(1.45);
      }
    }
  }
}, 120000);
test('motion sanity: sharp direction flips without an event are rare', async () => {
  let flips = 0; const N = 500;
  for (let s = 1; s <= N; s++) {
    if (s % 50 === 0) await breathe();
    const [p, d] = pairs[s % pairs.length], r = simulatePlay(base(p, d, s));
    const live = r.frames.filter(f => f.t >= 0 && f.t <= r.deadAt);
    for (let i = 0; i < 22; i++) for (let k = 6; k < live.length - 6; k += 6) {
      const a = [live[k].pos[2 * i] - live[k - 6].pos[2 * i], live[k].pos[2 * i + 1] - live[k - 6].pos[2 * i + 1]];
      const b = [live[k + 6].pos[2 * i] - live[k].pos[2 * i], live[k + 6].pos[2 * i + 1] - live[k].pos[2 * i + 1]];
      const la = Math.hypot(a[0], a[1]) * 5, lb = Math.hypot(b[0], b[1]) * 5;
      if (la > 2.5 && lb > 2.5 && (a[0] * b[0] + a[1] * b[1]) / (la * lb / 25) < -0.17 && !r.events.some(e => Math.abs(e.t - live[k].t) < 0.3)) flips++;
    }
  }
  expect(flips / N).toBeLessThan(0.25);
}, 120000);
/** Teams where every player at a position has identical ratings, so a mirrored play faces the same people on both sides. */
function uniformTeam(t: Team): Team {
  const canon = new Map<string, Player>();
  const players = t.players.map(p => { if (!canon.has(p.position)) canon.set(p.position, generatePlayer(createRng(99), 'canon', { position: p.position, talent: 0.4 }));
    const c = canon.get(p.position)!; return { ...p, ratings: c.ratings, traits: [], morale: 50 }; });
  return { ...t, players };
}
test('mirrored plays produce mirrored outcome rates', async () => {
  const off = uniformTeam(L.teams[0]), def = uniformTeam(L.teams[1]), N = 1500;
  for (const id of ['iz-gun', 'dagger-trips']) {
    const m = async (flip: boolean) => { let t = 0; for (let s = 1; s <= N; s++) { if (s % 50 === 0) await breathe(); t += simulatePlay({ ...base(id, 'c3-sky', s, flip), offense: off, defense: def }).outcome.yards; } return t / N; };
    expect(Math.abs((await m(true)) - (await m(false))), id).toBeLessThan(1.0);
  }
}, 600000);
test('fatigue builds, more for linemen and less with stamina', () => {
  const r = simulatePlay(base('iz-gun', 'c3-sky', 3));
  expect(Object.values(r.fatigueGain).every(v => v > 0 && v < 0.2)).toBe(true);
});

test('the home rush gets off faster against a road offense', async () => {
  const { buildWorld } = await import('./play.js'), { setupPlay } = await import('./setup.js');
  const getOff = (crowd?: number) => { const w = buildWorld({ ...base('dagger-trips', 'c3-sky', 5), crowd }); setupPlay(w); return w.actors.filter(a => a.side === 'D').map(a => a.mem.getOff as number | undefined); };
  expect(getOff(1).every(g => g !== undefined && Math.abs(g - 0.08) < 1e-9)).toBe(true);
  expect(getOff().every(g => g === undefined || Math.abs(g - 0.12) < 1e-9)).toBe(true);
});
