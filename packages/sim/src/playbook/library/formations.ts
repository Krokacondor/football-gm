import { buildFormation, type FormationDesc } from '../formations.js';
import type { Formation } from '../schema.js';

/** Formation descriptors. Strength is drawn to the right (+y); exactly two receivers stand on the line. Original, generic names. */
const D: FormationDesc[] = [
  // Shotgun, 11 personnel
  { id: 'gun-dbl', name: 'Shotgun Doubles', personnel: '11', backfield: 'gun', family: 'spread', backs: 'gunR', place: { X: ['wide', 'L'], H: ['slot', 'L'], Y: ['inline', 'R'], Z: ['wideOff', 'R'] } },
  { id: 'gun-trips', name: 'Shotgun Trips Right', personnel: '11', backfield: 'gun', family: 'trips', backs: 'gunL', place: { X: ['wide', 'L'], Y: ['inline', 'R'], H: ['slot', 'R'], Z: ['wideOff', 'R'] } },
  { id: 'gun-trips-open', name: 'Shotgun Trips Open', personnel: '11', backfield: 'gun', family: 'trips', backs: 'gunL', place: { Y: ['inline', 'L'], H: ['slot', 'R'], X: ['tripsOut', 'R'], Z: ['wide', 'R'] } },
  { id: 'gun-bunch', name: 'Shotgun Bunch Right', personnel: '11', backfield: 'gun', family: 'bunch', backs: 'gunL', place: { X: ['wide', 'L'], H: ['bunchPoint', 'R'], Z: ['bunchOut', 'R'], Y: ['bunchIn', 'R'] } },
  { id: 'gun-wing', name: 'Shotgun Wing', personnel: '11', backfield: 'gun', family: 'spread', backs: 'gunR', place: { X: ['wide', 'L'], H: ['slot', 'L'], Y: ['wing', 'R'], Z: ['wide', 'R'] } },
  { id: 'gun-stack', name: 'Shotgun Stack', personnel: '11', backfield: 'gun', family: 'bunch', backs: 'gunR', place: { X: ['wide', 'L'], Y: ['wing', 'L'], Z: ['wide', 'R'], H: ['stack', 'R'] } },
  { id: 'gun-empty-32', name: 'Empty Three by Two', personnel: '11', backfield: 'gun', family: 'empty', backs: 'none', place: { X: ['wide', 'L'], RB: ['slot', 'L'], Y: ['inline', 'R'], H: ['slot', 'R'], Z: ['wideOff', 'R'] } },
  { id: 'gun-empty-41', name: 'Empty Four by One', personnel: '11', backfield: 'gun', family: 'empty', backs: 'none', place: { X: ['wide', 'L'], Y: ['inline', 'R'], H: ['slot', 'R'], RB: ['tripsOut', 'R'], Z: ['wideOff', 'R'] } },
  // Shotgun, 10 / 01 / 00 / 12
  { id: 'gun-spread-10', name: 'Shotgun Spread', personnel: '10', backfield: 'gun', family: 'spread', backs: 'gunR', place: { X: ['wide', 'L'], H2: ['slot', 'L'], H: ['slot', 'R'], Z: ['wide', 'R'] } },
  { id: 'gun-trips-10', name: 'Shotgun Trips Spread', personnel: '10', backfield: 'gun', family: 'trips', backs: 'gunL', place: { X: ['wide', 'L'], H: ['slot', 'R'], H2: ['tripsOut', 'R'], Z: ['wide', 'R'] } },
  { id: 'gun-bunch-10', name: 'Shotgun Bunch Spread', personnel: '10', backfield: 'gun', family: 'bunch', backs: 'gunL', place: { X: ['wide', 'L'], H: ['bunchPoint', 'R'], H2: ['bunchOut', 'R'], Z: ['bunchIn', 'R'] } },
  { id: 'gun-empty-01', name: 'Empty Tight', personnel: '01', backfield: 'gun', family: 'empty', backs: 'none', place: { X: ['wide', 'L'], H: ['slot', 'L'], Y: ['inline', 'R'], H2: ['slot', 'R'], Z: ['wideOff', 'R'] } },
  { id: 'gun-empty-00', name: 'Empty Five Wide', personnel: '00', backfield: 'gun', family: 'empty', backs: 'none', place: { X: ['wide', 'L'], H2: ['slot', 'L'], H: ['slot', 'R'], H3: ['tripsOut', 'R'], Z: ['wide', 'R'] } },
  { id: 'gun-12', name: 'Shotgun Two Tight', personnel: '12', backfield: 'gun', family: 'twoTE', backs: 'gunR', place: { Y: ['inline', 'L'], X: ['wideOff', 'L'], Y2: ['inline', 'R'], Z: ['wideOff', 'R'] } },
  // Pistol
  { id: 'pistol-ace', name: 'Pistol Ace', personnel: '11', backfield: 'pistol', family: 'pistol', backs: 'pistol', place: { X: ['wide', 'L'], H: ['slot', 'L'], Y: ['inline', 'R'], Z: ['wideOff', 'R'] } },
  { id: 'pistol-twins', name: 'Pistol Twins', personnel: '11', backfield: 'pistol', family: 'pistol', backs: 'pistol', place: { Y: ['inline', 'L'], H: ['slot', 'L'], X: ['slot', 'R'], Z: ['wide', 'R'] } },
  { id: 'pistol-trips', name: 'Pistol Trips', personnel: '11', backfield: 'pistol', family: 'trips', backs: 'pistol', place: { X: ['wide', 'L'], Y: ['inline', 'R'], H: ['slot', 'R'], Z: ['wideOff', 'R'] } },
  { id: 'pistol-12', name: 'Pistol Wing', personnel: '12', backfield: 'pistol', family: 'pistol', backs: 'pistol', place: { X: ['wide', 'L'], Y: ['inline', 'R'], Y2: ['wing', 'R'], Z: ['wideOff', 'R'] } },
  // Singleback
  { id: 'sb-dbl', name: 'Singleback Doubles', personnel: '11', backfield: 'under', family: 'ace', backs: 'single', place: { X: ['wide', 'L'], H: ['slot', 'L'], Y: ['inline', 'R'], Z: ['wideOff', 'R'] } },
  { id: 'sb-trips', name: 'Singleback Trips', personnel: '11', backfield: 'under', family: 'trips', backs: 'single', place: { X: ['wide', 'L'], Y: ['inline', 'R'], H: ['slot', 'R'], Z: ['wideOff', 'R'] } },
  { id: 'sb-twins', name: 'Singleback Twins', personnel: '11', backfield: 'under', family: 'ace', backs: 'single', place: { Y: ['inline', 'L'], X: ['wideOff', 'L'], H: ['slot', 'R'], Z: ['wide', 'R'] } },
  { id: 'sb-ace', name: 'Singleback Ace', personnel: '12', backfield: 'under', family: 'ace', backs: 'single', place: { Y: ['inline', 'L'], X: ['wideOff', 'L'], Y2: ['inline', 'R'], Z: ['wideOff', 'R'] } },
  { id: 'sb-wing', name: 'Singleback Wing', personnel: '12', backfield: 'under', family: 'twoTE', backs: 'single', place: { X: ['wide', 'L'], Y: ['inline', 'R'], Y2: ['wing', 'R'], Z: ['wideOff', 'R'] } },
  { id: 'sb-tight', name: 'Singleback Tight', personnel: '12', backfield: 'under', family: 'twoTE', backs: 'single', place: { Y: ['inline', 'L'], X: ['flex', 'L'], Y2: ['inline', 'R'], Z: ['flex', 'R'] } },
  { id: 'sb-jumbo', name: 'Jumbo', personnel: '13', backfield: 'under', family: 'heavy', backs: 'single', place: { Y: ['inline', 'L'], X: ['wideOff', 'L'], Y2: ['inline', 'R'], Y3: ['wing', 'R'] } },
  { id: 'sb-trey', name: 'Trey Right', personnel: '13', backfield: 'under', family: 'heavy', backs: 'single', place: { X: ['wide', 'L'], Y: ['inline', 'R'], Y2: ['wing', 'R'], Y3: ['flex', 'R'] } },
  // Two backs
  { id: 'i-pro', name: 'I Pro', personnel: '21', backfield: 'under', family: 'iForm', backs: 'i', place: { X: ['wide', 'L'], Y: ['inline', 'R'], Z: ['wideOff', 'R'] } },
  { id: 'i-twins', name: 'I Twins', personnel: '21', backfield: 'under', family: 'iForm', backs: 'i', place: { Y: ['inline', 'L'], X: ['slot', 'R'], Z: ['wide', 'R'] } },
  { id: 'i-off-strong', name: 'Offset I Strong', personnel: '21', backfield: 'under', family: 'iForm', backs: 'offsetStrong', place: { X: ['wide', 'L'], Y: ['inline', 'R'], Z: ['wideOff', 'R'] } },
  { id: 'i-off-weak', name: 'Offset I Weak', personnel: '21', backfield: 'under', family: 'iForm', backs: 'offsetWeak', place: { X: ['wide', 'L'], Y: ['inline', 'R'], Z: ['wideOff', 'R'] } },
  { id: 'split-21', name: 'Split Backs', personnel: '21', backfield: 'under', family: 'split', backs: 'split', place: { X: ['wide', 'L'], Y: ['inline', 'R'], Z: ['wideOff', 'R'] } },
  { id: 'i-heavy', name: 'Heavy I', personnel: '22', backfield: 'under', family: 'heavy', backs: 'i', place: { Y: ['inline', 'L'], Y2: ['inline', 'R'], X: ['wideOff', 'R'] } },
  { id: 'i-wing', name: 'I Wing', personnel: '22', backfield: 'under', family: 'heavy', backs: 'i', place: { X: ['wide', 'L'], Y: ['inline', 'R'], Y2: ['wing', 'R'] } },
  { id: 'gl-23', name: 'Goal Line', personnel: '23', backfield: 'under', family: 'goalLine', backs: 'i', place: { Y: ['inline', 'L'], Y2: ['inline', 'R'], Y3: ['wing', 'R'] } },
  { id: 'gl-23-off', name: 'Goal Line Offset', personnel: '23', backfield: 'under', family: 'goalLine', backs: 'offsetStrong', place: { Y: ['inline', 'L'], Y3: ['wing', 'L'], Y2: ['inline', 'R'] } },
];

export const FORMATIONS: Formation[] = D.map(buildFormation);
