import { describe, expect, test } from 'vitest';
import { generateLeague } from '@fgm/people';
import { defenseLineup, offenseLineup, ovr, type Personnel } from './actors.js';
import { PERSONNEL_SLOTS } from './playbook/schema.js';
import { trimToMinimums } from './testkit.js';
import { CORE_LIBRARY } from './playbook/core.js';

const L = generateLeague(3, 16);
test.each(['11', '12', '21', '10'] as const)('offense lineup %s has 11 distinct players incl. QB and five linemen', (pers) => {
  for (const t of L.teams) {
    const m = offenseLineup(t, pers, new Map());
    expect(m.size).toBe(11); expect(new Set([...m.values()].map(p => p.id)).size).toBe(11);
    for (const s of ['QB', 'LT', 'LG', 'C', 'RG', 'RT', 'RB', 'X', 'Z']) expect(m.has(s)).toBe(true);
  }
});
test('defense lineups for base and nickel have 11 distinct players', () => {
  for (const t of L.teams) for (const id of ['43-over', 'nickel-425'] as const) {
    const m = defenseLineup(t, CORE_LIBRARY.fronts.find(f => f.id === id)!, new Map());
    expect(m.size).toBe(11); expect(new Set([...m.values()].map(p => p.id)).size).toBe(11);
    expect(m.has('NB')).toBe(id === 'nickel-425');
  }
});
test('tired starters sit when a backup exists', () => {
  const t = L.teams[0], rb1 = t.depth.offense.RB[0];
  expect(offenseLineup(t, '11', new Map([[rb1, 0.9]])).get('RB')!.id).not.toBe(rb1);
  expect(offenseLineup(t, '11', new Map([[rb1, 0.05]])).get('RB')!.id).toBe(rb1);
});

test('offenseLineup fills every personnel group with 11 distinct players, even from a minimum roster', () => {
  const team = generateLeague(7, 16).teams[0];
  const lean = { ...team, players: trimToMinimums(team) };
  expect(lean.players.length).toBeLessThan(45);
  for (const t of [team, lean]) for (const p of Object.keys(PERSONNEL_SLOTS) as Personnel[]) {
    const m = offenseLineup(t, p, new Map());
    expect([...m.keys()].sort()).toEqual(['QB', 'LT', 'LG', 'C', 'RG', 'RT', ...PERSONNEL_SLOTS[p]].sort());
    expect(new Set([...m.values()].map(x => x.id)).size).toBe(11);
    for (const pl of m.values()) expect(t.players).toContain(pl);
  }
});

describe('rotation', () => {
  const t0 = L.teams.find(t => 'DT1' in t.depth.defense)!, front = CORE_LIBRARY.fronts.find(f => f.slots.some(s => s.slot === 'DT1') && f.slots.every(s => s.slot !== 'NT'))!;
  const starter = t0.players.find(p => p.id === t0.depth.defense.DT1[0])!, o = ovr(starter, 'IDL');
  const starters = new Set(Object.values(t0.depth.defense).map(ids => ids[0]));
  const others = t0.players.filter(p => !starters.has(p.id)).sort((a, b) => ovr(b, 'IDL') - ovr(a, 'IDL'));
  const close = others.find(p => ovr(p, 'IDL') >= o - 12 && ovr(p, 'IDL') <= o + 12)!, far = others.find(p => ovr(p, 'IDL') <= o - 20)!;
  const withBackup = (b: string) => ({ ...t0, depth: { ...t0.depth, defense: { ...t0.depth.defense, DT1: [starter.id, b] } } });
  test('a tired defensive tackle comes out for a close backup', () => {
    expect(defenseLineup(withBackup(close.id), front, new Map([[starter.id, 0.2]])).get('DT1')!.id).toBe(close.id);
    expect(defenseLineup(withBackup(close.id), front, new Map([[starter.id, 0.05]])).get('DT1')!.id).toBe(starter.id);
  });
  test('but not for one 20 points worse', () => {
    expect(defenseLineup(withBackup(far.id), front, new Map([[starter.id, 0.2]])).get('DT1')!.id).toBe(starter.id);
  });
  // Plan E task 10: a workhorse back sat for nobody, carrying 28 a game (NFL leaders ~21); every NFL back is spelled, edge rushers share more.
  test('a tired star back gives way to a backup up to 35 overall worse, but not one 41+ worse', () => {
    const t = L.teams[0], rb1 = t.players.find(p => p.id === t.depth.offense.RB[0])!, o = ovr(rb1, 'RB');
    const pick = (lo: number, hi: number) => t.players.find(p => p.id !== rb1.id && ovr(p, 'RB') <= o - lo && ovr(p, 'RB') >= o - hi && !Object.values(t.depth.offense).some(ids => ids[0] === p.id))!;
    const mid = pick(28, 35), far = pick(41, 99), withRb = (b: string) => ({ ...t, depth: { ...t.depth, offense: { ...t.depth.offense, RB: [rb1.id, b] } } });
    expect(offenseLineup(withRb(mid.id), '11', new Map([[rb1.id, 0.2]])).get('RB')!.id).toBe(mid.id);
    expect(offenseLineup(withRb(far.id), '11', new Map([[rb1.id, 0.2]])).get('RB')!.id).toBe(rb1.id);
  });
  test('the quarterback stays in at 0.9', () => {
    const t = L.teams[0]; expect(offenseLineup(t, '11', new Map([[t.depth.offense.QB[0], 0.9]])).get('QB')!.id).toBe(t.depth.offense.QB[0]);
  });
  test('an empty depth list prefers a player with the position as a secondary', () => {
    const t = L.teams.find(x => x.players.some(p => p.secondary.includes('FB')))!, sec = t.players.filter(p => p.secondary.includes('FB'));
    const fb = offenseLineup({ ...t, depth: { ...t.depth, offense: { ...t.depth.offense, FB: [] } } }, '21', new Map()).get('FB')!;
    expect(sec.map(p => p.id)).toContain(fb.id);
  });
  test('unavailable players are skipped', () => {
    const t = L.teams[0], qb = t.depth.offense.QB[0];
    expect(offenseLineup(t, '11', new Map(), new Set([qb])).get('QB')!.id).not.toBe(qb);
  });
});

// User report: a tackle lined up beside / behind the quarterback. With no fullback on the depth chart, the FB slot fell back to the
// best "fullback" on the roster by rating — a center, guard or tackle (blocking and power). NFL teams put a tight end or a back there.
test('with no fullback on the roster, the fullback is a tight end or a back, never a lineman', () => {
  const L = generateLeague(11, 32);
  for (const t0 of L.teams) {
    const t = { ...t0, depth: { ...t0.depth, offense: { ...t0.depth.offense, FB: [] } }, players: t0.players.filter(p => p.position !== 'FB') };
    for (const pers of ['21', '22'] as Personnel[]) {
      const fb = offenseLineup(t, pers, new Map()).get('FB');
      if (fb) expect(['TE', 'RB'], `${t.id} ${pers}`).toContain(fb.position);
    }
  }
});
