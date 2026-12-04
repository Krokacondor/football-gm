import type { Position } from '@fgm/core';
import type { Player, Team } from '@fgm/people';
import { ovr } from '../actors.js';

export const UNIT_KINDS = ['kickoff', 'kickReturn', 'punt', 'puntReturn', 'fieldGoal', 'fgBlock'] as const;
export type UnitKind = typeof UNIT_KINDS[number];
const range = (p: string, n: number) => Array.from({ length: n }, (_, i) => `${p}${i + 1}`);
/** Slot names per unit (spec §10.3 special teams). */
export const UNIT_SLOTS: Record<UnitKind, string[]> = {
  kickoff: ['K', ...range('L', 5), ...range('R', 5)],
  kickReturn: ['KR', 'KR2', ...range('F', 5), ...range('B', 4)],
  punt: ['P', 'LS', 'PP', 'G1', 'G2', ...range('W', 6)],
  puntReturn: ['PR', ...range('J', 4), ...range('R', 6)],
  fieldGoal: ['K', 'H', 'LS', ...range('L', 8)],
  fgBlock: range('B', 11),
};

const TIRED = 0.85;
/** Who plays on a special-teams unit: specialists from the depth chart, then the best fits by role; 11 distinct players, never fewer, never an unavailable one. */
export function unitLineup(team: Team, kind: UnitKind, fatigue: ReadonlyMap<string, number>, unavailable: ReadonlySet<string> = new Set()): Map<string, Player> {
  const byId = new Map(team.players.map(p => [p.id, p])), used = new Set<string>(unavailable), m = new Map<string, Player>();
  const sp = team.depth.special, o = team.depth.offense, d = team.depth.defense;
  const starters = new Set([...Object.values(o), ...Object.values(d)].map(ids => ids[0]).filter(Boolean));
  const fresh = (p: Player) => (fatigue.get(p.id) ?? 0) < TIRED;
  const avail = () => team.players.filter(p => !used.has(p.id));
  const put = (slot: string, p: Player | undefined) => { const q = p ?? avail().sort((a, b) => ovr(b, b.position) - ovr(a, a.position) || a.id.localeCompare(b.id))[0]; m.set(slot, q); used.add(q.id); };
  const fromDepth = (ids: readonly string[]) => ids.map(id => byId.get(id)).find(p => p && !used.has(p.id));
  /** Best available by a score, preferring listed positions and (optionally) non-starters. */
  const best = (score: (p: Player) => number, positions: Position[], benchFirst: boolean) => avail()
    .sort((a, b) => Number(positions.includes(b.position)) - Number(positions.includes(a.position)) || (benchFirst ? Number(starters.has(a.id)) - Number(starters.has(b.id)) : 0)
      || Number(fresh(b)) - Number(fresh(a)) || score(b) - score(a) || a.id.localeCompare(b.id))[0];
  const cover = (p: Player) => p.ratings.speed + p.ratings.tackling, block = (p: Player) => p.ratings.strength + p.ratings.runBlock, fast = (p: Player) => p.ratings.speed + p.ratings.agility;
  const COVER: Position[] = ['LB', 'S', 'CB', 'WR', 'TE', 'RB'];
  switch (kind) {
    case 'kickoff': put('K', fromDepth(sp.K)); for (const s of UNIT_SLOTS.kickoff.slice(1)) put(s, best(cover, COVER, true)); break;
    case 'kickReturn':
      put('KR', fromDepth(sp.KR)); put('KR2', fromDepth(sp.KR) ?? best(fast, ['RB', 'WR', 'CB'], true));
      for (const s of UNIT_SLOTS.kickReturn.slice(2)) put(s, best(block, ['TE', 'LB', 'FB', 'S'], true)); break;
    case 'punt':
      put('P', fromDepth(sp.P)); put('LS', fromDepth(sp.LS)); put('G1', best(fast, ['CB', 'WR', 'S'], true)); put('G2', best(fast, ['CB', 'WR', 'S'], true));
      put('PP', best(block, ['FB', 'LB', 'S'], true)); for (const s of range('W', 6)) put(s, best(block, ['LB', 'TE', 'FB', 'EDGE'], true)); break;
    case 'puntReturn':
      put('PR', fromDepth(sp.PR)); for (const s of range('J', 4)) put(s, best(p => p.ratings.press + p.ratings.speed, ['CB', 'S'], true));
      for (const s of range('R', 6)) put(s, best(block, ['LB', 'EDGE', 'TE', 'S'], true)); break;
    case 'fieldGoal':
      put('K', fromDepth(sp.K)); put('H', fromDepth(sp.H)); put('LS', fromDepth(sp.LS));
      for (const [i, k] of (['LT', 'LG', 'C', 'RG', 'RT'] as const).entries()) put(`L${i + 1}`, fromDepth(o[k]));
      for (const s of ['L6', 'L7', 'L8']) put(s, best(block, ['TE', 'OT', 'OG'], false)); break;
    case 'fgBlock':
      for (const [i, s] of range('B', 11).entries()) put(s, best(p => p.ratings.strength + p.ratings.speed + (i < 7 ? p.ratings.powerRush : p.ratings.ballSkills), i < 7 ? ['IDL', 'EDGE', 'LB'] : ['CB', 'S', 'LB'], false)); break;
  }
  return m;
}
