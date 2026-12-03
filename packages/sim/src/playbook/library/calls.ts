import type { BlitzToken, DefenseCall, Front, Shell } from '../schema.js';
import { defenseFits } from '../situations.js';

export type Stop = 'run' | 'quick' | 'deep' | 'screen' | 'shortYardage' | 'playAction';
export interface CallTemplate {
  id: string; name: string; shell: Shell; rush: DefenseCall['rush']; blitzers: BlitzToken[]; drop?: DefenseCall['drop']; press?: boolean;
  rotate?: DefenseCall['rotate']; spy?: boolean; family: DefenseCall['family']; tags: DefenseCall['tags']; stops: Stop[]; groups: Front['group'][]; maxFronts?: number;
}
type O = Partial<CallTemplate>;
const ALL: Front['group'][] = ['base', 'nickel', 'dime'];
const cov = (id: string, name: string, shell: Shell, stops: Stop[], o: O = {}): CallTemplate =>
  ({ id, name, shell, rush: 4, blitzers: [], family: 'coverage', tags: [shell === 'c0' || shell === 'c1' || shell === 'c2man' ? 'man' : 'zone'], stops, groups: ALL, ...o });
const pr = (id: string, name: string, shell: Shell, rush: DefenseCall['rush'], blitzers: BlitzToken[], stops: Stop[], o: O = {}): CallTemplate =>
  ({ id, name, shell, rush, blitzers, family: 'pressure', tags: ['blitz', shell === 'c0' || shell === 'c1' || shell === 'c2man' ? 'man' : 'zone'], stops, groups: ['base', 'nickel'], ...o });

export const CALL_TEMPLATES: CallTemplate[] = [
  // Coverages
  cov('c1', 'Cover 1', 'c1', ['quick', 'run'], { groups: ['base', 'nickel', 'dime', 'goalLine'] }),
  cov('c1-press', 'Cover 1 Press', 'c1', ['quick', 'screen'], { press: true, groups: ['nickel', 'base', 'dime', 'goalLine'] }),
  cov('c1-spy', 'Cover 1 Spy', 'c1', ['run', 'quick'], { spy: true }),
  cov('c2', 'Cover 2', 'c2', ['deep', 'screen']),
  cov('c2-cloud', 'Cover 2 Cloud', 'c2', ['quick', 'screen'], { press: true }),
  cov('tampa2', 'Tampa 2', 'tampa2', ['deep', 'quick']),
  cov('c2man', '2-Man', 'c2man', ['quick', 'deep']),
  cov('c2man-press', '2-Man Press', 'c2man', ['quick', 'deep'], { press: true }),
  cov('c3', 'Cover 3 Sky', 'c3', ['run', 'deep']),
  cov('c3-buzz', 'Cover 3 Buzz', 'c3', ['run', 'deep'], { rotate: 'weak' }),
  cov('c3-press', 'Cover 3 Press', 'c3', ['quick', 'deep'], { press: true }),
  cov('c3-spy', 'Cover 3 Spy', 'c3', ['run', 'deep'], { spy: true }),
  cov('c4', 'Quarters', 'c4', ['deep', 'playAction']),
  cov('c4-press', 'Quarters Press', 'c4', ['deep', 'quick'], { press: true }),
  cov('c6', 'Cover 6', 'c6', ['deep', 'playAction']),
  cov('c6-press', 'Cover 6 Press', 'c6', ['deep', 'quick'], { press: true }),
  cov('drop8', 'Drop Eight', 'c3', ['deep', 'screen'], { rush: 3, drop: 'weakEnd', groups: ['nickel', 'dime', 'base'] }),
  cov('drop8-c2', 'Three-Man Two Deep', 'c2', ['deep', 'screen'], { rush: 3, drop: 'weakEnd', groups: ['nickel', 'dime'] }),
  cov('drop8-c4', 'Three-Man Quarters', 'c4', ['deep'], { rush: 3, drop: 'strongEnd', groups: ['dime', 'nickel'] }),
  cov('zero-tight', 'Zero Tight', 'c0', ['run', 'shortYardage'], { groups: ['goalLine', 'base'] }),
  cov('gl-man', 'Goal Line Man', 'c1', ['run', 'shortYardage'], { press: true, groups: ['goalLine', 'base'] }),
  cov('c2man-spy', '2-Man Spy', 'c2man', ['quick', 'run'], { spy: true, groups: ['nickel', 'dime'] }),
  cov('tampa2-press', 'Tampa 2 Press', 'tampa2', ['deep', 'screen'], { press: true, groups: ['nickel', 'dime', 'base'] }),
  // Pressures
  pr('a-gap', 'A-Gap Double', 'c0', 6, ['LB', 'LB'], ['run', 'quick']),
  pr('a-gap-mug', 'A-Gap Mug', 'c1', 5, ['LB'], ['run', 'quick'], { groups: ['nickel', 'base', 'dime'] }),
  pr('nickel-fire', 'Nickel Fire', 'c3', 5, ['NB'], ['quick', 'run'], { groups: ['nickel', 'dime'] }),
  pr('nickel-blitz', 'Nickel Blitz', 'c1', 5, ['NB'], ['quick', 'playAction'], { groups: ['nickel', 'dime'] }),
  pr('corner-fire', 'Corner Fire', 'c3', 5, ['CB'], ['quick', 'screen'], { groups: ['nickel', 'base', 'dime'] }),
  pr('corner-zero', 'Corner Blitz Zero', 'c0', 6, ['CB', 'LB'], ['quick']),
  pr('safety-fire', 'Safety Fire', 'c3', 5, ['SS'], ['run', 'playAction']),
  pr('safety-blitz', 'Safety Blitz', 'c1', 5, ['SS'], ['run', 'quick'], { groups: ['base', 'nickel', 'goalLine'] }),
  pr('zero', 'Zero Blitz', 'c0', 6, ['LB', 'NB'], ['quick', 'run'], { groups: ['nickel', 'dime'] }),
  pr('zero-max', 'Zero Max', 'c0', 7, ['LB', 'NB', 'SS'], ['quick', 'shortYardage'], { groups: ['nickel', 'base'] }),
  pr('sim', 'Sim Pressure', 'c3', 4, ['LB'], ['quick', 'screen'], { drop: 'strongEnd' }),
  pr('sim-weak', 'Sim Weak', 'c3', 4, ['LB'], ['quick', 'screen'], { drop: 'weakEnd', groups: ['nickel', 'base', 'dime'] }),
  pr('sim-quarters', 'Sim Quarters', 'c4', 4, ['NB'], ['quick', 'deep'], { drop: 'strongEnd', groups: ['nickel', 'dime'] }),
  pr('fire-zone', 'Fire Zone', 'c3', 5, ['LB'], ['run', 'quick'], { drop: 'strongEnd' }),
  pr('fire-zone-weak', 'Fire Zone Weak', 'c3', 5, ['LB'], ['run', 'quick'], { drop: 'weakEnd' }),
  pr('overload', 'Overload Zone', 'c3', 6, ['LB', 'SS'], ['quick', 'run']),
  pr('overload-man', 'Overload Man', 'c1', 6, ['LB', 'NB'], ['quick'], { groups: ['nickel', 'dime'] }),
  pr('twist', 'Edge Twist', 'c1', 4, ['LB'], ['quick', 'run'], { drop: 'weakEnd' }),
  pr('dime-blitz', 'Dime Blitz', 'c1', 5, ['DB'], ['quick'], { groups: ['dime'] }),
  pr('dime-fire', 'Dime Fire', 'c3', 5, ['DB'], ['quick', 'screen'], { groups: ['dime'] }),
  pr('double-dog', 'Double Dog', 'c1', 6, ['LB', 'LB'], ['run', 'playAction'], { groups: ['base', 'nickel', 'goalLine'] }),
  pr('mike', 'Mike Blitz', 'c3', 5, ['LB'], ['run'], { groups: ['base', 'nickel', 'dime'] }),
  pr('gl-pinch', 'Goal Line Pinch', 'c0', 7, ['LB', 'LB'], ['run', 'shortYardage'], { groups: ['goalLine', 'base'] }),
  pr('gl-zero', 'Goal Line Zero', 'c0', 6, ['LB'], ['run', 'shortYardage'], { groups: ['goalLine', 'base'] }),
  pr('spy-blitz', 'Blitz Spy', 'c1', 5, ['NB'], ['quick', 'run'], { spy: true, groups: ['nickel', 'dime'] }),
  pr('cross-dog', 'Cross Dog', 'c2man', 6, ['LB', 'NB'], ['quick', 'run'], { groups: ['nickel', 'base'] }),
];

const hash = (s: string) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };
/** Compose templates with fronts: round-robin over the template's groups (fronts by id within a group, rotated per template), up to maxFronts. */
export function buildDefense(fronts: Front[], templates: CallTemplate[], defaultMax = 5): DefenseCall[] {
  const out: DefenseCall[] = [];
  for (const t of templates) {
    const lists = t.groups.map(g => { const l = fronts.filter(f => f.group === g).sort((a, b) => a.id.localeCompare(b.id)), k = l.length ? hash(t.id) % l.length : 0; return [...l.slice(k), ...l.slice(0, k)]; });
    const picked: Front[] = [];
    for (let i = 0; picked.length < (t.maxFronts ?? defaultMax) && lists.some(l => l.length > i); i++) for (const l of lists) if (l[i] && picked.length < (t.maxFronts ?? defaultMax)) picked.push(l[i]);
    for (const f of picked) {
      const call: DefenseCall = { id: `${f.id}/${t.id}`, name: `${f.name}, ${t.name}`, frontId: f.id, shell: t.shell, rush: t.rush, blitzers: [...t.blitzers],
        family: t.family, tags: [...t.tags], stops: [...t.stops], fits: [] };
      if (t.drop) call.drop = t.drop; if (t.press) call.press = true; if (t.rotate) call.rotate = t.rotate; if (t.spy) call.spy = true;
      call.fits = defenseFits(call, f);
      out.push(call);
    }
  }
  return out;
}
