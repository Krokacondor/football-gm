import type { KickSpec } from './kick.js';
import { UNIT_KINDS, type UnitKind } from './units.js';

/** A special-teams play: the unit, the kick (for kicking units) and the scheme (returns, blocks, fakes). */
export interface SpecialPlay { id: string; name: string; unit: UnitKind; kick?: KickSpec; scheme?: 'middle' | 'left' | 'right' | 'wall' | 'block' | 'safe' | 'fake' | 'hands' }
const ko = (id: string, name: string, kick: KickSpec): SpecialPlay => ({ id, name, unit: 'kickoff', kick });
const ret = (id: string, name: string, unit: UnitKind, scheme: SpecialPlay['scheme']): SpecialPlay => ({ id, name, unit, scheme });
const pu = (id: string, name: string, kick: KickSpec): SpecialPlay => ({ id, name, unit: 'punt', kick });

/** The standard special-teams library (spec §10.4: fixed standard units, about 25 plays). */
export const ST_LIBRARY: SpecialPlay[] = [
  ko('ko-deep-middle', 'Kickoff, deep middle', { kind: 'kickoff', aimX: 62, aimY: 0, style: 'deep' }),
  ko('ko-deep-left', 'Kickoff, deep left', { kind: 'kickoff', aimX: 62, aimY: -12, style: 'directional' }),
  ko('ko-deep-right', 'Kickoff, deep right', { kind: 'kickoff', aimX: 62, aimY: 12, style: 'directional' }),
  ko('ko-squib', 'Squib kick', { kind: 'squib', aimX: 35, aimY: 0 }),
  ko('ko-onside', 'Onside kick', { kind: 'onside', aimX: 12, aimY: 10 }),
  ko('ko-onside-surprise', 'Surprise onside kick', { kind: 'onside', aimX: 12, aimY: -10 }),
  ret('kr-middle', 'Kick return, middle', 'kickReturn', 'middle'), ret('kr-left', 'Kick return, left', 'kickReturn', 'left'),
  ret('kr-right', 'Kick return, right', 'kickReturn', 'right'), ret('kr-wall', 'Kick return, wall', 'kickReturn', 'wall'),
  ret('kr-hands', 'Hands team', 'kickReturn', 'hands'),
  pu('p-standard', 'Punt', { kind: 'punt', aimX: 45, aimY: 0, style: 'deep' }),
  pu('p-left', 'Punt, directional left', { kind: 'punt', aimX: 42, aimY: -15, style: 'directional' }),
  pu('p-right', 'Punt, directional right', { kind: 'punt', aimX: 42, aimY: 15, style: 'directional' }),
  pu('p-pooch', 'Pooch punt', { kind: 'punt', aimX: 33, aimY: 8, style: 'pooch' }),
  pu('p-rugby', 'Rugby punt', { kind: 'punt', aimX: 40, aimY: 10, style: 'rugby' }),
  ret('pr-middle', 'Punt return, middle', 'puntReturn', 'middle'), ret('pr-left', 'Punt return, left', 'puntReturn', 'left'),
  ret('pr-right', 'Punt return, right', 'puntReturn', 'right'), ret('pr-safe', 'Punt safe', 'puntReturn', 'safe'),
  ret('pr-block', 'Punt block', 'puntReturn', 'block'),
  { id: 'fg-standard', name: 'Field goal', unit: 'fieldGoal', kick: { kind: 'fieldGoal', aimX: 0, aimY: 0 } },
  ret('fgb-middle', 'Field goal block, middle', 'fgBlock', 'middle'), ret('fgb-left', 'Field goal block, left edge', 'fgBlock', 'left'),
  ret('fgb-right', 'Field goal block, right edge', 'fgBlock', 'right'),
  { id: 'fake-punt-pass', name: 'Fake punt, pass', unit: 'punt', scheme: 'fake' },
  { id: 'fake-fg-run', name: 'Fake field goal, run', unit: 'fieldGoal', scheme: 'fake' },
];

export function validateSpecialLibrary(lib: SpecialPlay[]): string[] {
  const errs: string[] = [], ids = new Set<string>();
  for (const p of lib) {
    if (ids.has(p.id)) errs.push(`duplicate special play ${p.id}`); ids.add(p.id);
    if (!(UNIT_KINDS as readonly string[]).includes(p.unit)) errs.push(`${p.id}: unknown unit ${p.unit}`);
    const kicking = p.unit === 'kickoff' || p.unit === 'punt' || p.unit === 'fieldGoal';
    if (kicking && p.scheme !== 'fake' && !p.kick) errs.push(`${p.id}: kicking play needs a kick`);
    if (!kicking && !p.scheme) errs.push(`${p.id}: return or block play needs a scheme`);
  }
  return errs;
}
