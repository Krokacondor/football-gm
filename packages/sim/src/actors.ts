import type { Position, Ratings } from '@fgm/core';
import { overall, type Player, type Team } from '@fgm/people';
import { limitsFor, type Body, type Limits } from './kinematics.js';
import { effective } from './ratings.js';

export type Side = 'O' | 'D';
export interface Actor extends Body {
  id: string; playerId: string; side: Side; slot: string; pos: Position;
  base: Ratings; traits: string[]; morale: number; fatigue: number;
  lim: Limits; brain: string;
  mem: Record<string, number | string | boolean | undefined | [number, number][]>;
}
export type Personnel = '11' | '12' | '21' | '10';
const TIRED = 0.85;

export function makeActor(p: Player, side: Side, slot: string, x: number, y: number, fatigue: number): Actor {
  const a: Actor = { id: `${side}:${slot}`, playerId: p.id, side, slot, pos: p.position, base: p.ratings, traits: p.traits, morale: p.morale, fatigue,
    x, y, vx: 0, vy: 0, lim: { vmax: 0, amax: 0 }, brain: 'idle', mem: {} };
  a.lim = limitsFor(effective(a, 'speed', { tags: [] }), effective(a, 'acceleration', { tags: [] }), effective(a, 'agility', { tags: [] }));
  return a;
}

/** Fill slots from depth lists in order, skipping tired players when a fresher option exists, never using a player twice. */
function filler(team: Team, fatigue: ReadonlyMap<string, number>) {
  const used = new Set<string>(), byId = new Map(team.players.map(p => [p.id, p]));
  return (ids: readonly string[], pos: Position): Player => {
    const avail = ids.filter(id => !used.has(id));
    const fallback = [...team.players].filter(p => !used.has(p.id)).sort((a, b) => overall(b.ratings, pos) - overall(a.ratings, pos) || a.id.localeCompare(b.id)).map(p => p.id);
    const pool = avail.length > 0 ? avail : fallback;
    const id = pool.find(i => (fatigue.get(i) ?? 0) < TIRED) ?? pool[0];
    used.add(id);
    return byId.get(id)!;
  };
}

export function offenseLineup(team: Team, personnel: Personnel, fatigue: ReadonlyMap<string, number>): Map<string, Player> {
  const d = team.depth.offense, take = filler(team, fatigue), m = new Map<string, Player>();
  const wr = [...d.WR1, ...d.WR2, ...d.WR3].filter((id, i, a) => a.indexOf(id) === i);
  const te = [...d.TE1, ...d.TE2].filter((id, i, a) => a.indexOf(id) === i);
  m.set('QB', take(d.QB, 'QB'));
  for (const s of ['LT', 'LG', 'C', 'RG', 'RT'] as const) m.set(s, take(d[s], s === 'C' ? 'C' : s.endsWith('T') ? 'OT' : 'OG'));
  m.set('RB', take(d.RB, 'RB'));
  m.set('X', take([d.WR1[0], ...wr], 'WR')); m.set('Z', take([d.WR2[0], ...wr], 'WR'));
  if (personnel === '11' || personnel === '10') m.set('H', take([d.WR3[0], ...wr], 'WR'));
  if (personnel === '10') m.set('H2', take(wr, 'WR'));
  if (personnel !== '10') m.set('Y', take([d.TE1[0], ...te], 'TE'));
  if (personnel === '12') m.set('Y2', take([d.TE2[0], ...te], 'TE'));
  if (personnel === '21') m.set('FB', take(d.FB, 'FB'));
  return m;
}

const SLOT_POS: Record<string, Position> = { LE: 'EDGE', RE: 'EDGE', DT1: 'IDL', DT2: 'IDL', NT: 'IDL', WLB: 'LB', MLB: 'LB', SLB: 'LB', LILB: 'LB', RILB: 'LB',
  LOLB: 'EDGE', ROLB: 'EDGE', CB1: 'CB', CB2: 'CB', NB: 'CB', FS: 'S', SS: 'S' };

/** Base uses the team's own front; nickel replaces SLB (4-3) or RILB (3-4) with the nickel back. */
export function defenseLineup(team: Team, family: 'base' | 'nickel', fatigue: ReadonlyMap<string, number>): Map<string, Player> {
  const d = team.depth.defense, take = filler(team, fatigue), m = new Map<string, Player>();
  const is34 = 'NT' in d, dropped = is34 ? 'RILB' : 'SLB';
  for (const slot of Object.keys(d)) {
    if (slot === 'NB' && family !== 'nickel') continue;
    if (slot === dropped && family === 'nickel') continue;
    const pos = is34 && (slot === 'LE' || slot === 'RE') ? 'IDL' : SLOT_POS[slot];
    m.set(slot, take(d[slot], pos));
  }
  return m;
}
