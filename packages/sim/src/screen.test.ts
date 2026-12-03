import { expect, test, vi } from 'vitest';
import type { PlayResult } from './play.js';
import { CORE_LIBRARY } from './playbook/core.js';
import type { Library, OffensePlay } from './playbook/schema.js';
import { range, runOn, share } from './testkit.js';

// Many-play tests: generous timeout so a loaded parallel run does not fail them.
vi.setConfig({ testTimeout: 60000 });

const scr = (id: string, formationId: string, target: string, kind: 'rb' | 'wr' | 'te', routes: OffensePlay['routes'], release: number): OffensePlay =>
  ({ id, name: id, formationId, kind: 'pass', dropSteps: 0, protection: 'slide', tags: ['quick'], routes, reads: [target], screen: { target, kind, release } });
const SCREENS: Library = { ...CORE_LIBRARY, offense: [...CORE_LIBRARY.offense,
  scr('rbscreen-gun', 'gun-11-2x2', 'RB', 'rb', { RB: { route: 'swing' }, X: { route: 'go' }, Z: { route: 'go' }, H: { route: 'seam' }, Y: { route: 'seam' } }, 0.9),
  scr('bubble-trips', 'gun-11-trips', 'H', 'wr', { H: { route: 'bubble' }, Z: { route: 'go' }, X: { route: 'go' }, Y: { route: 'seam' } }, 0),
  scr('tunnel-2x2', 'gun-11-2x2', 'Z', 'wr', { Z: { route: 'tunnel' }, X: { route: 'go' }, H: { route: 'go' }, Y: { route: 'seam' } }, 0)] };

const throwEv = (r: PlayResult) => r.events.find(e => e.kind === 'throw');
const targetOf = (r: PlayResult) => r.actors.find(a => a.id === throwEv(r)?.actor)?.slot;
const throwT = (r: PlayResult) => throwEv(r)?.t ?? Infinity;
const completions = (lib: Library, id: string, call: string, n: number) => range(n).map(s => runOn(lib, id, call, s)).filter(r => r.outcome.stats.completion);
const frameAt = (r: PlayResult, t: number) => r.frames.reduce((b, f) => (Math.abs(f.t - t) < Math.abs(b.t - t) ? f : b));
const catchT = (r: PlayResult) => r.events.find(e => e.kind === 'catch')!.t;
const catchX = (r: PlayResult) => { const f = frameAt(r, catchT(r)); return f.pos[2 * f.holder]; };
function olAheadOfCatch(r: PlayResult, dt: number): number {
  const f = frameAt(r, catchT(r) + dt), cx = f.pos[2 * f.holder], cy = f.pos[2 * f.holder + 1];
  return r.actors.filter((a, k) => ['LT', 'LG', 'C', 'RG', 'RT'].includes(a.slot) && a.side === 'O' && f.pos[2 * k] > cx && Math.abs(f.pos[2 * k + 1] - cy) < 7).length;
}

test('screens are thrown to the target in at least 85% vs Cover 3', () => { for (const id of ['rbscreen-gun', 'bubble-trips', 'tunnel-2x2']) expect(share(30, s => targetOf(runOn(SCREENS, id, 'c3-sky', s)) === SCREENS.offense.find(p => p.id === id)!.screen!.target), id).toBeGreaterThanOrEqual(0.85); });
test('screen catches happen within 2 yd of the line in 85% of completions', () => { const c = completions(SCREENS, 'rbscreen-gun', 'c3-sky', 30); expect(c.length).toBeGreaterThan(10); expect(c.filter(r => catchX(r) <= 2).length / c.length).toBeGreaterThanOrEqual(0.85); });
test('on an RB screen at least two linemen are in front of the catch within 0.8 s in 60%', () => { const c = completions(SCREENS, 'rbscreen-gun', 'c3-sky', 30); expect(c.filter(r => olAheadOfCatch(r, 0.8) >= 2).length / c.length).toBeGreaterThanOrEqual(0.6); });
test('bubble is out by 1.0 s in 90%', () => { expect(share(30, s => throwT(runOn(SCREENS, 'bubble-trips', 'c1-man', s)) <= 1.0)).toBeGreaterThanOrEqual(0.9); });
test('screens end with a whistle vs man and zone', () => { for (const id of ['rbscreen-gun', 'bubble-trips', 'tunnel-2x2']) for (const c of ['c1-man', 'c3-sky', 'c0-blitz']) expect(runOn(SCREENS, id, c, 3).outcome.end).not.toBe('timeout'); });
