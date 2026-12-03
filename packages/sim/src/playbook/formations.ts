import type { Formation, FormationFamily, Personnel } from './schema.js';

export const OL_SLOTS = [
  { slot: 'LT', x: -0.9, y: -3.5 }, { slot: 'LG', x: -0.7, y: -1.75 }, { slot: 'C', x: -0.5, y: 0 },
  { slot: 'RG', x: -0.7, y: 1.75 }, { slot: 'RT', x: -0.9, y: 3.5 },
];

export type Place = 'wide' | 'wideOff' | 'slot' | 'slotLine' | 'inline' | 'wing' | 'flex' | 'bunchPoint' | 'bunchOut' | 'bunchIn' | 'tripsOut' | 'stack';
/** Right-side spots; the left side mirrors y. x < 0 is behind the line of scrimmage. */
const PLACES: Record<Place, [number, number]> = {
  wide: [-0.6, 19], wideOff: [-1.4, 18.5], slot: [-1.4, 9.5], slotLine: [-0.6, 9.5], inline: [-0.8, 5.3], wing: [-1.6, 6.6], flex: [-1.4, 7.8],
  bunchPoint: [-0.6, 8.4], bunchOut: [-1.7, 9.6], bunchIn: [-1.7, 7.2], tripsOut: [-1.4, 14], stack: [-1.9, 19],
};
export type Backs = 'gunR' | 'gunL' | 'pistol' | 'single' | 'i' | 'offsetStrong' | 'offsetWeak' | 'split' | 'none';
const BACKS: Record<Backs, Record<string, [number, number]>> = {
  gunR: { QB: [-5.2, 0], RB: [-5.4, 1.9] }, gunL: { QB: [-5.2, 0], RB: [-5.4, -1.9] }, pistol: { QB: [-4.2, 0], RB: [-7.2, 0] },
  single: { QB: [-1.2, 0], RB: [-6.3, 0] }, i: { QB: [-1.2, 0], FB: [-4, 0], RB: [-6.6, 0] },
  offsetStrong: { QB: [-1.2, 0], FB: [-4, 1.6], RB: [-6.6, 0] }, offsetWeak: { QB: [-1.2, 0], FB: [-4, -1.6], RB: [-6.6, 0] },
  split: { QB: [-1.2, 0], RB: [-5.3, 2.2], FB: [-5.3, -2.2] }, none: { QB: [-5.2, 0] },
};

export interface FormationDesc {
  id: string; name: string; personnel: Personnel; backfield: 'under' | 'gun' | 'pistol'; family: FormationFamily; backs: Backs;
  place: Record<string, [Place, 'L' | 'R']>;
}

/** Turn a descriptor (backfield set + receiver placements) into slot coordinates. Placed slots win over the backfield table. */
export function buildFormation(d: FormationDesc): Formation {
  const slots = [...OL_SLOTS.map(s => ({ ...s }))];
  for (const [slot, [x, y]] of Object.entries(BACKS[d.backs])) if (!d.place[slot]) slots.push({ slot, x, y });
  for (const [slot, [place, side]] of Object.entries(d.place)) { const [x, y] = PLACES[place]; slots.push({ slot, x, y: side === 'L' ? -y : y }); }
  return { id: d.id, name: d.name, personnel: d.personnel, under: d.backfield === 'under', family: d.family, backfield: d.backfield, slots };
}
