import type { RunConcept } from '../schema.js';
import type { Beat } from '../situations.js';
import type { Needs, RunConceptDef } from './concepts.js';

const ANY: Needs = { back: true };
const FB: Needs = { back: true, fb: true, families: ['iForm', 'split', 'heavy', 'goalLine'] };
const GUN: Needs = { back: true, gun: true };
const UNDER: Needs = { back: true, under: true };
const r = (id: string, name: string, scheme: RunConcept, side: RunConceptDef['side'], beats: Beat[], needs: Needs = ANY, carrier: RunConceptDef['carrier'] = 'RB'): RunConceptDef =>
  ({ id, name, family: 'run', scheme, side, carrier, needs, beats });
const sy = (id: string, name: string, scheme: RunConcept, side: RunConceptDef['side'], carrier: RunConceptDef['carrier'], needs: Needs): RunConceptDef =>
  ({ id, name, family: 'shortYardage', scheme, side, carrier, needs: { ...needs, families: ['goalLine', 'heavy', 'iForm'] }, beats: ['heavyBox'] });

export const RUN_CONCEPTS: RunConceptDef[] = [
  r('iz', 'Inside Zone', 'insideZone', 'strong', ['lightBox', 'zone']),
  r('iz-w', 'Inside Zone Weak', 'insideZone', 'weak', ['lightBox']),
  r('iz-mid', 'Zone Middle', 'insideZone', 'middle', ['lightBox', 'blitz']),
  r('oz', 'Outside Zone', 'outsideZone', 'strong', ['lightBox', 'blitz']),
  r('oz-w', 'Outside Zone Weak', 'outsideZone', 'weak', ['lightBox']),
  r('stretch', 'Stretch', 'outsideZone', 'strong', ['lightBox'], { back: true, only: ['spread', 'pistol', 'trips', 'ace'] }),
  r('stretch-w', 'Stretch Weak', 'outsideZone', 'weak', ['lightBox'], { back: true, only: ['ace', 'twoTE', 'pistol'] }),
  r('split-zone', 'Split Zone', 'insideZone', 'weak', ['heavyBox'], { back: true, only: ['twoTE', 'pistol', 'ace', 'heavy'] }),
  r('duo', 'Duo', 'duo', 'strong', ['heavyBox', 'lightBox']),
  r('duo-w', 'Duo Weak', 'duo', 'weak', ['heavyBox']),
  r('power', 'Power', 'power', 'strong', ['heavyBox', 'zone']),
  r('power-w', 'Power Weak', 'power', 'weak', ['heavyBox']),
  r('belly', 'Belly', 'power', 'middle', ['heavyBox'], FB),
  r('counter', 'Counter', 'counter', 'strong', ['blitz', 'heavyBox']),
  r('counter-w', 'Counter Weak', 'counter', 'weak', ['blitz']),
  r('counter-gun', 'Gun Counter', 'counter', 'strong', ['blitz'], GUN),
  r('trap', 'Trap', 'trap', 'strong', ['blitz', 'lightBox']),
  r('trap-w', 'Trap Weak', 'trap', 'weak', ['blitz']),
  r('quick-trap', 'Quick Trap', 'trap', 'middle', ['blitz'], UNDER),
  r('iso', 'Iso', 'iso', 'strong', ['heavyBox'], FB),
  r('iso-w', 'Iso Weak', 'iso', 'weak', ['heavyBox'], FB),
  r('lead', 'Lead Strong', 'iso', 'strong', ['heavyBox', 'zone'], { back: true, fb: true, families: ['split', 'iForm'] }),
  r('toss', 'Toss', 'toss', 'strong', ['lightBox', 'blitz']),
  r('toss-w', 'Toss Weak', 'toss', 'weak', ['lightBox']),
  r('crack-toss', 'Crack Toss', 'toss', 'strong', ['blitz'], { back: true, only: ['trips', 'spread', 'bunch'] }),
  r('draw', 'Draw', 'draw', 'strong', ['blitz', 'lightBox'], GUN),
  r('draw-w', 'Draw Weak', 'draw', 'weak', ['blitz'], GUN),
  r('lead-draw', 'Lead Draw', 'draw', 'middle', ['blitz'], FB),
  r('qb-draw', 'Quarterback Draw', 'qbDraw', 'middle', ['blitz', 'man'], { back: false, gun: true }, 'QB'),
  r('dive', 'Fullback Dive', 'dive', 'middle', ['lightBox'], FB, 'FB'),
  // Short yardage
  sy('sneak', 'Quarterback Sneak', 'sneak', 'middle', 'QB', { under: true }),
  sy('wedge', 'Quarterback Wedge', 'sneak', 'strong', 'QB', { under: true }),
  sy('gl-dive', 'Goal Line Dive', 'dive', 'middle', 'FB', { fb: true }),
  sy('gl-iso', 'Goal Line Iso', 'iso', 'strong', 'RB', { back: true, fb: true }),
  sy('gl-iso-w', 'Goal Line Iso Weak', 'iso', 'weak', 'RB', { back: true, fb: true }),
  sy('gl-power', 'Goal Line Power', 'power', 'strong', 'RB', { back: true }),
  sy('gl-power-w', 'Goal Line Power Weak', 'power', 'weak', 'RB', { back: true }),
  sy('gl-toss', 'Goal Line Toss', 'toss', 'strong', 'RB', { back: true }),
  sy('sy-duo', 'Short Yardage Duo', 'duo', 'middle', 'RB', { back: true }),
  sy('fb-wedge', 'Fullback Wedge', 'dive', 'strong', 'FB', { fb: true }),
];
