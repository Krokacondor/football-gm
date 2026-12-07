import type { Position, RatingKey } from '@fgm/core';
import { TRAIT_CONFLICTS, TRAITS, type League, type Player, type Team } from '@fgm/people';

/** Paired runs tweak the odd-numbered teams (T01, T03, …); the even ones are left alone, and the same seeds run with and without. */
export const isTweaked = (teamId: string): boolean => Number(teamId.replace(/\D/g, '')) % 2 === 1;

/** +10 to these ratings for every player at these positions (spec §13 sensitivity). */
export interface SensitivitySpec { id: string; label: string; positions: Position[]; ratings: RatingKey[] }
export const SENSITIVITY_SPECS: readonly SensitivitySpec[] = [
  { id: 'ol-passblock', label: 'OL pass blocking → sacks allowed', positions: ['OT', 'OG', 'C'], ratings: ['passBlockPower', 'passBlockFinesse'] },
  { id: 'dl-passrush', label: 'EDGE/IDL pass rush → sacks made', positions: ['EDGE', 'IDL'], ratings: ['powerRush', 'finesseRush'] },
  { id: 'qb-accuracy', label: 'QB accuracy → completion %', positions: ['QB'], ratings: ['shortAccuracy', 'mediumAccuracy', 'deepAccuracy'] },
  { id: 'ol-runblock', label: 'OL/TE/FB run blocking → yards per carry', positions: ['OT', 'OG', 'C', 'TE', 'FB'], ratings: ['runBlock'] },
  { id: 'rb-running', label: 'RB vision, elusiveness, balance → yards per carry', positions: ['RB'], ratings: ['vision', 'elusiveness', 'balance'] },
  { id: 'db-coverage', label: 'CB/S coverage → opponent yards per attempt', positions: ['CB', 'S'], ratings: ['manCoverage', 'zoneCoverage'] },
  { id: 'wr-hands', label: 'WR/TE hands → completion %', positions: ['WR', 'TE'], ratings: ['hands', 'contestedCatch'] },
  { id: 'def-tackling', label: 'LB/S/CB tackling → opponent yards per carry', positions: ['LB', 'S', 'CB'], ratings: ['tackling'] },
  { id: 'k-kicking', label: 'K power and accuracy → kicking points per game', positions: ['K'], ratings: ['kickPower', 'kickAccuracy'] },
];

const mapTweaked = (L: League, f: (t: Team) => Team): League => ({ ...L, teams: L.teams.map(t => (isTweaked(t.id) ? f(t) : t)) });
const boost = (s: SensitivitySpec) => (L: League) => mapTweaked(L, t => ({ ...t, players: t.players.map(p => (s.positions.includes(p.position)
  ? { ...p, ratings: { ...p.ratings, ...Object.fromEntries(s.ratings.map(k => [k, Math.min(99, p.ratings[k] + 10)])) } } : p)) }));

/** A team's starters: first on each offensive and defensive depth slot, plus the kicker and punter. */
export function starterIds(t: Team): Set<string> {
  return new Set([...Object.values(t.depth.offense), ...Object.values(t.depth.defense), t.depth.special.K ?? [], t.depth.special.P ?? []].map(ids => ids[0]).filter(Boolean));
}
/** Positive traits that act on the field (return specialists excepted, spec §13). */
export const TRAIT_IDS: readonly string[] = TRAITS.filter(t => !t.negative && t.id !== 'punt_returner' && t.id !== 'kick_returner').map(t => t.id);
const conflicts = (id: string, p: Player) => TRAIT_CONFLICTS.some(([a, b]) => (a === id && p.traits.includes(b)) || (b === id && p.traits.includes(a)));
/** Starters who can take the trait: an eligible position, not already holding it, and no conflicting trait. */
export function traitReceivers(t: Team, traitId: string): Player[] {
  const tr = TRAITS.find(x => x.id === traitId)!, s = starterIds(t);
  return t.players.filter(p => s.has(p.id) && (tr.positions === 'any' || tr.positions.includes(p.position)) && !p.traits.includes(traitId) && !conflicts(traitId, p));
}
const giveTrait = (id: string) => (L: League) => mapTweaked(L, t => { const r = new Set(traitReceivers(t, id).map(p => p.id));
  return { ...t, players: t.players.map(p => (r.has(p.id) ? { ...p, traits: [...p.traits, id] } : p)) }; });
/** Trait rotation: each tweaked team gets one trait for its starters, rotating through TRAIT_IDS by team and league, so one run covers every trait. */
export function traitAssignments(L: League): Map<string, string> {
  const tweaked = L.teams.filter(t => isTweaked(t.id));
  return new Map(tweaked.map((t, i) => [t.id, TRAIT_IDS[(i + tweaked.length * (L.seed - 1)) % TRAIT_IDS.length]]));
}
const traitRotation = (L: League) => { const a = traitAssignments(L);
  return { ...L, teams: L.teams.map(t => { const id = a.get(t.id); if (!id) return t; const r = new Set(traitReceivers(t, id).map(p => p.id));
    return { ...t, players: t.players.map(p => (r.has(p.id) ? { ...p, traits: [...p.traits, id] } : p)) }; }) }; };
/** The starting quarterback is out: the backup moves to the top of the depth chart. */
const qb1Out = (L: League) => mapTweaked(L, t => ({ ...t, depth: { ...t.depth, offense: { ...t.depth.offense, QB: [...t.depth.offense.QB.slice(1), t.depth.offense.QB[0]] } } }));

/** Named team tweaks for paired calibration runs (workers receive a name, never a function). */
export const TWEAKS: Record<string, (L: League) => League> = {
  ...Object.fromEntries(SENSITIVITY_SPECS.map(s => [s.id, boost(s)])),
  ...Object.fromEntries(TRAIT_IDS.map(id => [`trait:${id}`, giveTrait(id)])),
  'qb1-out': qb1Out,
  'trait-rotation': traitRotation,
};
export function applyTweak(L: League, id: string | undefined): League {
  if (!id) return L;
  const f = TWEAKS[id]; if (!f) throw new Error(`unknown tweak ${id}`);
  return f(L);
}
