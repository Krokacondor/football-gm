import type { Position } from '@fgm/core';
import { overall, type Team } from '@fgm/people';
import { offenseLineup } from '../actors.js';
import { PERSONNEL_SLOTS, slotRole, type Personnel } from '../playbook/schema.js';

/** How well a roster suits each personnel group and style, each 0…1. */
export interface RosterFit { personnel: Record<Personnel, number>; qbMobility: number; olPass: number; olRun: number; fb: number }
const scale = (v: number) => Math.max(0, Math.min(1, (v - 40) / 40));

export function rosterFit(team: Team): RosterFit {
  const personnel = {} as Record<Personnel, number>;
  for (const p of Object.keys(PERSONNEL_SLOTS) as Personnel[]) {
    const m = offenseLineup(team, p, new Map()), slots = PERSONNEL_SLOTS[p];
    personnel[p] = scale(slots.reduce((s, slot) => s + overall(m.get(slot)!.ratings, slotRole(slot) as Position), 0) / slots.length);
  }
  const base = offenseLineup(team, '11', new Map()), ol = ['LT', 'LG', 'C', 'RG', 'RT'].map(s => base.get(s)!.ratings), qb = base.get('QB')!.ratings;
  const fbs = team.players.filter(p => p.position === 'FB').map(p => overall(p.ratings, 'FB'));
  return {
    personnel, qbMobility: scale((qb.speed + qb.agility) / 2),
    olPass: scale(ol.reduce((s, r) => s + (r.passBlockPower + r.passBlockFinesse) / 2, 0) / 5), olRun: scale(ol.reduce((s, r) => s + r.runBlock, 0) / 5),
    fb: fbs.length ? scale(Math.max(...fbs)) : 0,
  };
}
