import { ROUTE_DEPTH, type RouteName } from './routes.js';
import type { DefenseCall, Formation, Front, OffensePlay, RunConcept } from './schema.js';

export const OFF_SITUATIONS = ['firstDown', 'secondLong', 'secondShort', 'thirdLong', 'thirdMedium', 'thirdShort', 'redZone', 'goalLine', 'backedUp', 'twoMinute'] as const;
export type OffSituation = typeof OFF_SITUATIONS[number];
export const DEF_SITUATIONS = ['base', 'passDown', 'shortYardage', 'redZone', 'goalLine', 'twoMinute'] as const;
export type DefSituation = typeof DEF_SITUATIONS[number];
export const BEATS = ['man', 'zone', 'blitz', 'c2', 'c3', 'c4', 'press', 'lightBox', 'heavyBox'] as const;
export type Beat = typeof BEATS[number];

export interface Situation { primary: OffSituation; zone: 'redZone' | 'goalLine' | 'backedUp' | null; twoMinute: boolean; def: DefSituation; down: number; distance: number }

/** Classify a snap: down-and-distance, field zone, clock, and the matching defensive situation. */
export function situationOf(s: { down: number; distance: number; losX: number; twoMinute?: boolean }): Situation {
  const { down, distance: d } = s;
  const primary: OffSituation = down <= 1 ? 'firstDown' : down === 2 ? (d >= 7 ? 'secondLong' : 'secondShort') : d >= 7 ? 'thirdLong' : d >= 3 ? 'thirdMedium' : 'thirdShort';
  const zone = s.losX >= 95 ? 'goalLine' : s.losX >= 80 ? 'redZone' : s.losX <= 5 ? 'backedUp' : null;
  const twoMinute = s.twoMinute ?? false;
  const def: DefSituation = zone === 'goalLine' ? 'goalLine' : twoMinute ? 'twoMinute' : zone === 'redZone' ? 'redZone'
    : primary === 'thirdShort' ? 'shortYardage' : primary === 'thirdLong' || primary === 'thirdMedium' || primary === 'secondLong' ? 'passDown' : 'base';
  return { primary, zone, twoMinute, def, down, distance: d };
}

const VERTICAL: RouteName[] = ['go', 'seam', 'fade', 'wheel', 'sluggo', 'postCorner', 'post', 'corner'];
/** How deep a route threatens: vertical routes count as 20 yd. */
export const routeThreat = (route: RouteName, depth?: number): number => (VERTICAL.includes(route) ? Math.max(20, depth ?? 0) : depth ?? ROUTE_DEPTH[route]);
const deepestRead = (p: OffensePlay) => Math.max(0, ...(p.reads ?? []).map(r => { const x = p.routes?.[r]; return x ? routeThreat(x.route, x.depth) : 0; }));
const HEAVY = ['21', '22', '23', '13'];
const scheme = (p: OffensePlay): RunConcept | undefined => p.run?.concept;
const is = (p: OffensePlay, ...fam: NonNullable<OffensePlay['family']>[]) => fam.includes(p.family!);

/** The situations a play is built for (plan C fit table). */
export function offenseFits(p: OffensePlay, f: Formation): OffSituation[] {
  const run = p.kind === 'run' && p.family === 'run', pass = p.kind === 'pass';
  const out: OffSituation[] = [];
  if (!is(p, 'shortYardage', 'redZone')) out.push('firstDown');
  if ((pass && !is(p, 'redZone')) || (run && ['insideZone', 'outsideZone', 'counter', 'toss', 'draw', 'qbDraw', 'duo'].includes(scheme(p)!))) out.push('secondLong');
  if (run || is(p, 'playAction', 'vertical')) out.push('secondShort');
  if ((is(p, 'quick', 'dropback', 'vertical', 'max') && deepestRead(p) >= 8) || is(p, 'screen') || (run && scheme(p) === 'draw')) out.push('thirdLong');
  if ((is(p, 'quick', 'dropback') && deepestRead(p) >= 4) || is(p, 'screen')) out.push('thirdMedium');
  if (is(p, 'shortYardage') || (run && ['insideZone', 'duo', 'power', 'iso', 'sneak', 'dive'].includes(scheme(p)!)) || is(p, 'quick')) out.push('thirdShort');
  if (is(p, 'redZone', 'quick', 'playAction') || run || (is(p, 'dropback') && !p.tags.includes('deep'))) out.push('redZone');
  if (is(p, 'shortYardage', 'redZone') || (run && HEAVY.includes(f.personnel)) || (is(p, 'playAction') && p.playAction?.boot)) out.push('goalLine');
  if ((run && !['toss', 'counter'].includes(scheme(p)!)) || is(p, 'quick') || (is(p, 'playAction') && f.under)) out.push('backedUp');
  if (is(p, 'quick', 'dropback', 'vertical', 'screen', 'max') && ['10', '11', '01', '00'].includes(f.personnel)) out.push('twoMinute');
  return out;
}

/** The situations a defensive call fits (plan C table). */
export function defenseFits(c: DefenseCall, f: Front): DefSituation[] {
  const out: DefSituation[] = [], g = f.group;
  if ((g === 'base' || g === 'nickel') && c.rush <= 5) out.push('base');
  if (g === 'nickel' || g === 'dime') out.push('passDown');
  if (g === 'base' || g === 'goalLine') out.push('shortYardage');
  if (['c0', 'c1', 'c2man', 'c4', 'c6', 'tampa2'].includes(c.shell)) out.push('redZone');
  if (g === 'goalLine' || (g === 'base' && (c.shell === 'c0' || c.shell === 'c1'))) out.push('goalLine');
  if (['c2', 'c3', 'c4', 'c6', 'tampa2'].includes(c.shell) && c.rush <= 4) out.push('twoMinute');
  return out;
}
/** Which offensive personnel a front is built to face. */
export function personnelAnswer(f: Front): ('heavy' | 'regular' | 'light')[] {
  return f.group === 'base' ? ['heavy', 'regular'] : f.group === 'nickel' ? ['regular', 'light'] : f.group === 'dime' ? ['light'] : ['heavy'];
}
