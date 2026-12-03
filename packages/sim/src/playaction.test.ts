import { expect, test, vi } from 'vitest';
import type { Team } from '@fgm/people';
import { CORE_LIBRARY } from './playbook/core.js';
import type { Library, OffensePlay } from './playbook/schema.js';
import { bootSideOk, meanLbX, meanThrowT, range, runOn, share } from './testkit.js';

// Many-play tests: generous timeout so a loaded parallel run does not fail them.
vi.setConfig({ testTimeout: 60000 });

const base = CORE_LIBRARY.offense.find(p => p.id === 'curlflat-sb')!;
const PA: Library = { ...CORE_LIBRARY, offense: [...CORE_LIBRARY.offense,
  { ...base, id: 'pa-curlflat-sb', name: 'PA Curl-Flat', playAction: { fake: 'outsideZone' } },
  { ...CORE_LIBRARY.offense.find(p => p.id === 'slantflat-2x2')!, id: 'pa-slantflat-2x2', name: 'PA Slant-Flat', playAction: { fake: 'insideZone' } },
  { id: 'boot-sb', name: 'Boot Flood', formationId: 'sb-12', kind: 'pass', dropSteps: 5, protection: 'slide', tags: [], playAction: { fake: 'outsideZone', boot: true },
    routes: { X: { route: 'go' }, Y: { route: 'drag', depth: 8 }, Y2: { route: 'drag', depth: 3 }, Z: { route: 'post' } }, reads: ['Y', 'Y2', 'X', 'Z'] } as OffensePlay] };

test('play-action pulls second-level defenders toward the line', () => { expect(meanLbX(PA, 'curlflat-sb', 1.0) - meanLbX(PA, 'pa-curlflat-sb', 1.0)).toBeGreaterThanOrEqual(0.8); });
// Ruling (final fix pass): the fake delays when the QB's eyes come up. Throw times are confounded by receiver readiness
// (without a fake the QB mostly waits to 1.9 s anyway), so the test checks the first read, not the first throw.
test('the fake costs time: the QB first read comes 0.45 s later on average', () => {
  const firstRead = (id: string) => { const ts = range(40).map(s => runOn(PA, id, 'c3-sky', s).checks.find(c => c.kind === 'read' && c.actors[0] === 'O:QB')?.t).filter((t): t is number => t !== undefined); return ts.reduce((a, b) => a + b, 0) / ts.length; };
  expect(firstRead('pa-slantflat-2x2') - firstRead('slantflat-2x2')).toBeGreaterThanOrEqual(0.45);
});
test('the fake never makes a throw come earlier', () => { expect(meanThrowT(PA, 'pa-curlflat-sb')).toBeGreaterThanOrEqual(meanThrowT(PA, 'curlflat-sb') - 0.05); });
test('boot: the QB throws from 5+ yd outside the ball, away from the fake, in 80%', () => { expect(share(40, s => bootSideOk(runOn(PA, 'boot-sb', 'c3-sky', s)))).toBeGreaterThanOrEqual(0.8); });
test('boot works flipped too', () => { expect(share(20, s => bootSideOk(runOn(PA, 'boot-sb', 'c3-sky', s, { flip: true })))).toBeGreaterThanOrEqual(0.7); });
test('linebackers who recognize plays bite less', () => {
  const sharp = (t: Team) => ({ ...t, players: t.players.map(p => p.position === 'LB' ? { ...p, ratings: { ...p.ratings, playRecognition: Math.min(99, p.ratings.playRecognition + 20) } } : p) });
  expect(meanLbX(PA, 'pa-curlflat-sb', 1.0, sharp)).toBeGreaterThan(meanLbX(PA, 'pa-curlflat-sb', 1.0));
});
test('play-action plays log the second-level read and end with a whistle', () => {
  for (const id of ['pa-curlflat-sb', 'boot-sb']) for (const c of ['c3-sky', 'c1-man', 'c0-blitz']) {
    const r = runOn(PA, id, c, 4); expect(r.outcome.end).not.toBe('timeout');
    expect(r.checks.some(k => k.kind === 'read' && k.outcome.includes('fake'))).toBe(true);
  }
});
