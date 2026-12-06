import type { Position, Ratings } from '@fgm/core';
import { overall, type Player, type SituationTag, type Team } from '@fgm/people';
import { limitsFor, type Body, type Limits } from './kinematics.js';
import { effective } from './ratings.js';
import { PERSONNEL_SLOTS, slotRole, type Front, type FrontRole, type Personnel } from './playbook/schema.js';
export type { Personnel };

export type Side = 'O' | 'D';
export interface Actor extends Body {
  id: string; playerId: string; side: Side; slot: string; pos: Position;
  base: Ratings; traits: string[]; morale: number; fatigue: number;
  lim: Limits; brain: string;
  mem: Record<string, number | string | boolean | undefined | [number, number][]>;
}
const TIRED = 0.85;
/** Position overall, cached per player: lineups are built several times a snap and sort by it. Ratings don't change during a game. */
const OVR = new WeakMap<Player, Map<Position, number>>();
export function ovr(p: Player, pos: Position): number {
  let m = OVR.get(p); if (!m) OVR.set(p, (m = new Map()));
  let v = m.get(pos); if (v === undefined) m.set(pos, (v = overall(p.ratings, pos)));
  return v;
}

/** `tags`: the situation the actor plays in (weather footing lowers his speed limits). */
export function makeActor(p: Player, side: Side, slot: string, x: number, y: number, fatigue: number, tags: readonly SituationTag[] = []): Actor {
  const a: Actor = { id: `${side}:${slot}`, playerId: p.id, side, slot, pos: p.position, base: p.ratings, traits: p.traits, morale: p.morale, fatigue,
    x, y, vx: 0, vy: 0, lim: { vmax: 0, amax: 0 }, brain: 'idle', mem: {} };
  a.lim = limitsFor(effective(a, 'speed', { tags }), effective(a, 'acceleration', { tags }), effective(a, 'agility', { tags }));
  return a;
}

/**
 * The fatigue at which coaches rotate a fresh player in: linemen and backs early, quarterbacks and blockers up front almost never.
 * On the engine's scale a lineman gains about 0.03 a snap, so 0.1 is three or four snaps into a series.
 */
export const ROTATE_AT: Record<Position, number> = { IDL: 0.105, EDGE: 0.12, RB: 0.12, FB: 0.15, LB: 0.165, WR: 0.165, TE: 0.165, CB: 0.195, S: 0.21,
  QB: 0.95, OT: 0.95, OG: 0.95, C: 0.95, K: 0.95, P: 0.95, LS: 0.95 };
/** How far below the starter (overall) a fresh backup may be and still spell him; 12 unless listed (plan E task 10: every back is spelled; edge rushers share). */
export const ROTATE_FLOOR: Partial<Record<Position, number>> = { RB: 40, EDGE: 20 };

/**
 * Fill slots from depth lists in order, never using a player twice or one who is unavailable. A starter at his position's rotation
 * fatigue gives way to the next fresher player within 12 overall; failing that, one past TIRED gives way to anyone fresher. An empty
 * list falls back to players with the position as a secondary, then everyone, by overall.
 */
function filler(team: Team, fatigue: ReadonlyMap<string, number>, unavailable: ReadonlySet<string>) {
  const used = new Set<string>(), byId = new Map(team.players.map(p => [p.id, p]));
  return (ids: readonly string[], pos: Position): Player => {
    const open = (id: string) => !used.has(id) && !unavailable.has(id);
    const avail = ids.filter(id => id !== undefined && open(id) && byId.has(id));
    const plays = (p: Player) => p.position === pos || p.secondary.includes(pos);
    const fallback = () => team.players.filter(p => open(p.id))
      .sort((a, b) => Number(plays(b)) - Number(plays(a)) || ovr(b, pos) - ovr(a, pos) || a.id.localeCompare(b.id)).map(p => p.id);
    const pool = avail.length > 0 ? avail : fallback(), tired = (i: string) => fatigue.get(i) ?? 0, at = ROTATE_AT[pos] ?? 0.95;
    let id = pool[0];
    if (tired(id) >= at) {
      const floor = ovr(byId.get(id)!, pos) - (ROTATE_FLOOR[pos] ?? 12);
      id = pool.slice(1).find(i => tired(i) < at && ovr(byId.get(i)!, pos) >= floor) ?? (tired(id) >= TIRED ? pool.find(i => tired(i) < TIRED) ?? id : id);
    }
    used.add(id);
    return byId.get(id)!;
  };
}

const FILL_ORDER = ['RB', 'X', 'Z', 'H', 'H2', 'H3', 'Y', 'Y2', 'Y3', 'FB'];
const PRIMARY: Record<string, 'WR1' | 'WR2' | 'WR3' | 'TE1' | 'TE2'> = { X: 'WR1', Z: 'WR2', H: 'WR3', Y: 'TE1', Y2: 'TE2' };

/** QB and line, then the personnel group's skill slots from their depth lists; any gap falls back to the best player for that role. */
export function offenseLineup(team: Team, personnel: Personnel, fatigue: ReadonlyMap<string, number>, unavailable: ReadonlySet<string> = new Set()): Map<string, Player> {
  const d = team.depth.offense, take = filler(team, fatigue, unavailable), m = new Map<string, Player>();
  const uniq = (ids: string[]) => ids.filter((id, i, a) => a.indexOf(id) === i);
  const wr = uniq([...d.WR1, ...d.WR2, ...d.WR3]), te = uniq([...d.TE1, ...d.TE2]);
  m.set('QB', take(d.QB, 'QB'));
  for (const s of ['LT', 'LG', 'C', 'RG', 'RT'] as const) m.set(s, take(d[s], s === 'C' ? 'C' : s.endsWith('T') ? 'OT' : 'OG'));
  const want = PERSONNEL_SLOTS[personnel];
  for (const slot of FILL_ORDER.filter(s => want.includes(s))) {
    const role = slotRole(slot), first = PRIMARY[slot] ? [d[PRIMARY[slot]][0]] : [];
    if (role === 'WR') m.set(slot, take([...first, ...wr], 'WR'));
    else if (role === 'TE') m.set(slot, take([...first, ...te], 'TE'));
    else if (role === 'RB') m.set(slot, take(d.RB, 'RB'));
    // No fullback left: a tight end (H-back) or a back takes the spot, never a lineman (user report: a tackle lined up behind the QB).
    else m.set(slot, take([...d.FB, ...te, ...d.RB, ...team.players.filter(p => p.position === 'TE' || p.position === 'RB').map(p => p.id)], 'FB'));
  }
  return m;
}

const SLOT_POS: Record<string, Position> = { LE: 'EDGE', RE: 'EDGE', DT1: 'IDL', DT2: 'IDL', NT: 'IDL', WLB: 'LB', MLB: 'LB', SLB: 'LB', LILB: 'LB', RILB: 'LB',
  LOLB: 'EDGE', ROLB: 'EDGE', CB1: 'CB', CB2: 'CB', NB: 'CB', FS: 'S', SS: 'S' };
const ROLE_POS: Record<FrontRole, Position[]> = { DL: ['IDL', 'EDGE'], EDGE: ['EDGE', 'LB'], LB: ['LB'], CB: ['CB', 'S'], NB: ['CB', 'S'], DB: ['CB', 'S'], S: ['S', 'CB'] };

/** Positions a front slot wants, best first: ends (technique 5+) want edge rushers, interior linemen want tackles. */
function wantedPositions(s: Front['slots'][number]): Position[] {
  if (s.role === 'DL') return s.technique >= 5 ? ['EDGE', 'IDL'] : ['IDL', 'EDGE'];
  return ROLE_POS[s.role];
}

/** A slot draws from the depth chart only when the chart's player at that name plays the position the front wants there; the rest take the best available player at the wanted positions. No player is used twice. */
export function defenseLineup(team: Team, front: Front, fatigue: ReadonlyMap<string, number>, unavailable: ReadonlySet<string> = new Set()): Map<string, Player> {
  const d = team.depth.defense, take = filler(team, fatigue, unavailable), m = new Map<string, Player>();
  const is34 = 'NT' in d, used = new Set<string>();
  const chartPos = (slot: string): Position | undefined => (is34 && (slot === 'LE' || slot === 'RE') ? 'IDL' : SLOT_POS[slot]);
  const charted = front.slots.filter(s => s.slot in d && chartPos(s.slot) === wantedPositions(s)[0]), open = front.slots.filter(s => !charted.includes(s));
  for (const s of charted) { const p = take(d[s.slot], chartPos(s.slot)!); m.set(s.slot, p); used.add(p.id); }
  // Ends and edge slots first, so edge rushers are not used up as linebackers.
  const order = (s: Front['slots'][number]) => (s.role === 'EDGE' || (s.role === 'DL' && s.technique >= 5) ? 0 : 1);
  for (const s of [...open].sort((a, b) => order(a) - order(b))) {
    const want = wantedPositions(s);
    const ranked = team.players.filter(p => !used.has(p.id) && !unavailable.has(p.id) && want.includes(p.position))
      .sort((a, b) => want.indexOf(a.position) - want.indexOf(b.position) || ovr(b, b.position) - ovr(a, a.position) || a.id.localeCompare(b.id));
    const p = take(ranked.map(x => x.id), want[0]); m.set(s.slot, p); used.add(p.id);
  }
  return new Map(front.slots.map(s => [s.slot, m.get(s.slot)!]));
}
