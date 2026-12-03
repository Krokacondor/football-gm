import { expect, test, vi } from 'vitest';
import { generateLeague, overall } from '@fgm/people';
import { defenseLineup } from './actors.js';
import { FRONTS } from './playbook/library/fronts.js';
import { CORE_LIBRARY, frontOf } from './playbook/core.js';
import { validateLibrary } from './playbook/schema.js';
import { defSlots, runOn, withFront } from './testkit.js';

// Many-play tests: generous timeout so a loaded parallel run does not fail them.
vi.setConfig({ testTimeout: 60000 });

const L = generateLeague(7, 16), t43 = L.teams.find(t => !('NT' in t.depth.defense))!, t34 = L.teams.find(t => 'NT' in t.depth.defense)!;
test('every front fills 11 distinct players for 4-3 and 3-4 depth charts', () => {
  expect(FRONTS.length).toBe(12);
  for (const front of FRONTS) for (const team of [t43, t34]) {
    const m = defenseLineup(team, front, new Map());
    expect([...m.keys()].sort()).toEqual(front.slots.map(s => s.slot).sort());
    expect(new Set([...m.values()].map(p => p.id)).size).toBe(11);
  }
});
test('the fronts are valid', () => {
  expect(validateLibrary({ formations: [], offense: [], fronts: FRONTS, defense: [] })).toEqual([]);
});
test('dime back is a defensive back; goal line has at least 6 on the line', () => {
  const dime = FRONTS.find(f => f.id === 'dime-416')!, m = defenseLineup(t43, dime, new Map());
  expect(['CB', 'S']).toContain(m.get('DB')!.position);
  expect(FRONTS.find(f => f.id === 'gl-62')!.slots.filter(s => s.depth <= 1.5 && (s.role === 'DL' || s.role === 'EDGE')).length).toBeGreaterThanOrEqual(6);
});
test('core calls keep the plan B front for a 3-4 team', () => {
  const c3 = CORE_LIBRARY.defense.find(d => d.id === 'c3-sky')!, c1 = CORE_LIBRARY.defense.find(d => d.id === 'c1-man')!;
  expect(frontOf(CORE_LIBRARY, c3, true).id).toBe('34-odd'); expect(frontOf(CORE_LIBRARY, c3, false).id).toBe('43-over');
  expect(frontOf(CORE_LIBRARY, c1, true).id).toBe('nickel-335');
});
test('a dime call puts six defensive backs on the field and the play runs', () => {
  const lib = withFront(CORE_LIBRARY, 'c1-man', 'dime-416');
  const r = runOn(lib, 'verts-2x2', 'c1-man', 1);
  expect(defSlots(r).filter(s => ['CB1', 'CB2', 'NB', 'DB', 'FS', 'SS'].includes(s))).toHaveLength(6);
  expect(r.outcome.end).not.toBe('timeout');
});
test('goal-line and bear fronts run a play without error', () => {
  for (const [call, front] of [['c0-blitz', 'gl-62'], ['c3-sky', 'bear-46'], ['c2-zone', 'gl-62']] as const) {
    const r = runOn(withFront(CORE_LIBRARY, call, front), 'power-i', call, 2);
    expect(r.outcome.end).not.toBe('timeout');
    const r2 = runOn(withFront(CORE_LIBRARY, call, front), 'dagger-trips', call, 3);
    expect(r2.outcome.end).not.toBe('timeout');
  }
});

test('end and edge slots go to the best edge rushers, whatever the depth chart\'s scheme (final review)', () => {
  for (const front of FRONTS) for (const team of [t43, t34]) {
    const m = defenseLineup(team, front, new Map());
    const ends = front.slots.filter(s => s.role === 'EDGE' || (s.role === 'DL' && s.technique >= 5));
    const edges = team.players.filter(p => p.position === 'EDGE').sort((a, b) => overall(b.ratings, 'EDGE') - overall(a.ratings, 'EDGE'));
    const want = edges.slice(0, Math.min(ends.length, edges.length)).map(p => p.id), on = new Set([...m.values()].map(p => p.id));
    for (const id of want) expect(on.has(id), `${front.id} ${'NT' in team.depth.defense ? '3-4' : '4-3'} chart benches EDGE ${id}`).toBe(true);
  }
});
