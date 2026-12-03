import { OL_SLOTS } from './formations.js';
import { FRONTS } from './library/fronts.js';
import type { DefenseCall, Front, Library } from './schema.js';

const OL = OL_SLOTS;

/** Plan B starter library. Original, generic football concepts; plan C grows this. */
export const CORE_LIBRARY: Library = {
  formations: [
    { id: 'gun-11-2x2', name: 'Shotgun Doubles', personnel: '11', under: false, family: 'spread', backfield: 'gun', slots: [...OL,
      { slot: 'QB', x: -5.2, y: 0 }, { slot: 'RB', x: -5.4, y: -1.9 }, { slot: 'X', x: -0.6, y: -19 }, { slot: 'H', x: -1.4, y: -9.5 },
      { slot: 'Y', x: -0.8, y: 5.3 }, { slot: 'Z', x: -1.4, y: 18.5 }] },
    { id: 'gun-11-trips', name: 'Shotgun Trips Right', personnel: '11', under: false, family: 'trips', backfield: 'gun', slots: [...OL,
      { slot: 'QB', x: -5.2, y: 0 }, { slot: 'RB', x: -5.4, y: -1.9 }, { slot: 'X', x: -0.6, y: -19 }, { slot: 'Y', x: -0.8, y: 5.3 },
      { slot: 'H', x: -1.4, y: 9.5 }, { slot: 'Z', x: -1.4, y: 18.5 }] },
    { id: 'sb-12', name: 'Singleback Two Tight Ends', personnel: '12', under: true, family: 'twoTE', backfield: 'under', slots: [...OL,
      { slot: 'QB', x: -1.2, y: 0 }, { slot: 'RB', x: -6.3, y: 0 }, { slot: 'X', x: -0.6, y: -19 }, { slot: 'Y', x: -0.8, y: 5.3 },
      { slot: 'Y2', x: -1.6, y: 7.2 }, { slot: 'Z', x: -1.4, y: 18.5 }] },
    { id: 'i-21', name: 'I Formation', personnel: '21', under: true, family: 'iForm', backfield: 'under', slots: [...OL,
      { slot: 'QB', x: -1.2, y: 0 }, { slot: 'FB', x: -4, y: 0 }, { slot: 'RB', x: -6.6, y: 0 }, { slot: 'X', x: -0.6, y: -19 },
      { slot: 'Y', x: -0.8, y: 5.3 }, { slot: 'Z', x: -1.4, y: 18.5 }] },
  ],
  offense: [
    { id: 'iz-gun', name: 'Inside Zone', formationId: 'gun-11-2x2', kind: 'run', run: { concept: 'insideZone', carrier: 'RB', aimY: 1 }, dropSteps: 0, tags: [] },
    { id: 'oz-sb', name: 'Outside Zone', formationId: 'sb-12', kind: 'run', run: { concept: 'outsideZone', carrier: 'RB', aimY: 6 }, dropSteps: 0, tags: [] },
    { id: 'power-i', name: 'Power', formationId: 'i-21', kind: 'run', run: { concept: 'power', carrier: 'RB', aimY: 2.8 }, dropSteps: 0, tags: ['shortYardage'] },
    { id: 'dagger-trips', name: 'Dagger', formationId: 'gun-11-trips', kind: 'pass', dropSteps: 0, protection: 'slide', tags: ['deep'],
      routes: { H: { route: 'seam' }, Z: { route: 'dig', depth: 14 }, Y: { route: 'drag', depth: 4 }, X: { route: 'go' }, RB: { route: 'checkdown' } },
      reads: ['H', 'Z', 'Y', 'RB'] },
    { id: 'verts-2x2', name: 'Four Verticals', formationId: 'gun-11-2x2', kind: 'pass', dropSteps: 0, protection: 'slide', tags: ['deep'],
      routes: { X: { route: 'go' }, H: { route: 'seam' }, Y: { route: 'seam' }, Z: { route: 'go' }, RB: { route: 'checkdown' } },
      reads: ['H', 'Y', 'X', 'Z', 'RB'] },
    { id: 'mesh-2x2', name: 'Mesh', formationId: 'gun-11-2x2', kind: 'pass', dropSteps: 0, protection: 'slide', tags: ['quick'],
      routes: { H: { route: 'drag', depth: 2 }, Y: { route: 'drag', depth: 5 }, Z: { route: 'corner', depth: 10 }, X: { route: 'curl', depth: 10 }, RB: { route: 'angle' } },
      reads: ['Z', 'Y', 'H', 'RB'] },
    { id: 'slantflat-2x2', name: 'Slant-Flat', formationId: 'gun-11-2x2', kind: 'pass', dropSteps: 0, protection: 'slide', tags: ['quick'],
      routes: { X: { route: 'slant' }, H: { route: 'flat' }, Z: { route: 'slant' }, Y: { route: 'flat' }, RB: { route: 'checkdown' } },
      reads: ['X', 'Z', 'H', 'Y'] },
    { id: 'curlflat-sb', name: 'Curl-Flat', formationId: 'sb-12', kind: 'pass', dropSteps: 5, protection: 'slide', tags: [],
      routes: { X: { route: 'curl', depth: 12 }, Z: { route: 'curl', depth: 12 }, Y: { route: 'flat' }, Y2: { route: 'seam' }, RB: { route: 'checkdown' } },
      reads: ['Z', 'Y', 'X', 'Y2', 'RB'] },
  ],
  fronts: ['43-over', '34-odd', 'nickel-425', 'nickel-335'].map(id => FRONTS.find(f => f.id === id)!),
  defense: [
    { id: 'c1-man', name: 'Cover 1', frontId: 'nickel-425', shell: 'c1', rush: 4, blitzers: [], family: 'coverage', tags: ['man'] },
    { id: 'c3-sky', name: 'Cover 3', frontId: '43-over', shell: 'c3', rush: 4, blitzers: [], family: 'coverage', tags: ['zone'] },
    { id: 'c2-zone', name: 'Cover 2', frontId: 'nickel-425', shell: 'c2', rush: 4, blitzers: [], family: 'coverage', tags: ['zone'] },
    { id: 'c4-quarters', name: 'Quarters', frontId: '43-over', shell: 'c4', rush: 4, blitzers: [], family: 'coverage', tags: ['zone'] },
    { id: 'c0-blitz', name: 'Cover 0 Blitz', frontId: 'nickel-425', shell: 'c0', rush: 6, blitzers: ['LB', 'NB', 'LB'], family: 'pressure', tags: ['blitz', 'man'] },
    { id: 'c3-fire', name: 'Fire Zone', frontId: '43-over', shell: 'c3', rush: 5, blitzers: ['LB'], drop: 'strongEnd', family: 'pressure', tags: ['blitz', 'zone'] },
  ],
};

const CORE_34: Record<string, string> = { '43-over': '34-odd', 'nickel-425': 'nickel-335' };
/** The front a call is played from. Plan B parity: in CORE_LIBRARY only, a team with a 3-4 depth chart plays the 3-4 version. */
export function frontOf(lib: Library, call: DefenseCall, is34 = false): Front {
  const id = lib === CORE_LIBRARY && is34 ? CORE_34[call.frontId] ?? call.frontId : call.frontId;
  const f = lib.fronts.find(x => x.id === id);
  if (!f) throw new Error(`call ${call.id}: front ${id} not in library`);
  return f;
}
