import type { RouteName } from './routes.js';
import { ROUTE_NAMES } from './routes.js';
import { BEATS, DEF_SITUATIONS, OFF_SITUATIONS, type Beat, type DefSituation, type OffSituation } from './situations.js';

/** Local coords: offense attacks +x, LOS x = 0, ball at y = 0 before hash shift. Strong side drawn to the right (+y). */
export type Personnel = '10' | '11' | '12' | '13' | '21' | '22' | '23' | '01' | '00';
export const PERSONNEL_SLOTS: Record<Personnel, string[]> = {
  '10': ['X', 'Z', 'H', 'H2', 'RB'], '11': ['X', 'Z', 'H', 'Y', 'RB'], '12': ['X', 'Z', 'Y', 'Y2', 'RB'], '13': ['X', 'Y', 'Y2', 'Y3', 'RB'],
  '21': ['X', 'Z', 'Y', 'FB', 'RB'], '22': ['X', 'Y', 'Y2', 'FB', 'RB'], '23': ['Y', 'Y2', 'Y3', 'FB', 'RB'],
  '01': ['X', 'Z', 'H', 'H2', 'Y'], '00': ['X', 'Z', 'H', 'H2', 'H3'],
};
export type SlotRole = 'QB' | 'OL' | 'WR' | 'TE' | 'RB' | 'FB';
const ROLES: Record<string, SlotRole> = { QB: 'QB', LT: 'OL', LG: 'OL', C: 'OL', RG: 'OL', RT: 'OL', X: 'WR', Z: 'WR', H: 'WR', H2: 'WR', H3: 'WR',
  Y: 'TE', Y2: 'TE', Y3: 'TE', RB: 'RB', FB: 'FB' };
/** The football role of an offensive slot. */
export function slotRole(slot: string): SlotRole {
  const r = ROLES[slot];
  if (!r) throw new Error(`unknown offensive slot ${slot}`);
  return r;
}
export type FormationFamily = 'spread' | 'trips' | 'bunch' | 'empty' | 'ace' | 'twoTE' | 'pistol' | 'iForm' | 'split' | 'heavy' | 'goalLine';
export interface Formation {
  id: string; name: string; personnel: Personnel; under: boolean;
  family: FormationFamily; backfield: 'under' | 'gun' | 'pistol';
  slots: { slot: string; x: number; y: number }[];
}
export type RunConcept = 'insideZone' | 'outsideZone' | 'power' | 'duo' | 'counter' | 'trap' | 'iso' | 'toss' | 'draw' | 'sneak' | 'qbDraw' | 'dive';
export interface OffensePlay {
  id: string; name: string; formationId: string; kind: 'run' | 'pass';
  /** aimY: target gap at the LOS, relative to the ball, + = formation strong side. */
  run?: { concept: RunConcept; carrier: 'RB' | 'FB' | 'QB'; aimY: number };
  routes?: Partial<Record<string, { route: RouteName; depth?: number }>>;
  reads?: string[];
  protection?: 'slide' | 'man' | 'max';
  /** Play-action: the QB and back fake this run first; a boot rolls the QB away from the fake. */
  playAction?: { fake: RunConcept; boot?: boolean };
  /** Screens: linemen release at `release` s to block in front of the target; the QB throws only to the target. */
  screen?: { target: string; kind: 'rb' | 'wr' | 'te'; release: number };
  dropSteps: 0 | 3 | 5;
  tags: ('shortYardage' | 'quick' | 'deep')[];
  /** Library metadata (plan C): the concept it was built from, its family, personnel, what it beats and the situations it fits. */
  conceptId?: string;
  family?: 'quick' | 'dropback' | 'vertical' | 'max' | 'redZone' | 'playAction' | 'screen' | 'run' | 'shortYardage';
  personnel?: Personnel;
  beats?: Beat[];
  fits?: OffSituation[];
}
export type FrontRole = 'DL' | 'EDGE' | 'LB' | 'CB' | 'NB' | 'DB' | 'S';
export type FrontSide = 'left' | 'right' | 'strong' | 'weak' | 'middle';
export interface Front {
  id: string; name: string; group: 'base' | 'nickel' | 'dime' | 'goalLine'; scheme: '4-3' | '3-4' | 'any';
  /** technique: standard DL numbering (0 head-up C … 9 outside TE); used for DL/EDGE/LB. DBs align by rule. */
  slots: { slot: string; role: FrontRole; technique: number; depth: number; side: FrontSide }[];
}
export type Shell = 'c0' | 'c1' | 'c2' | 'c3' | 'c4' | 'c6' | 'c2man' | 'tampa2';
export type BlitzToken = 'LB' | 'NB' | 'SS' | 'FS' | 'CB' | 'DB';
export const BLITZ_TOKENS: BlitzToken[] = ['LB', 'NB', 'SS', 'FS', 'CB', 'DB'];
export interface DefenseCall {
  id: string; name: string;
  /** The front this call is played from (an id in Library.fronts). */
  frontId: string;
  shell: Shell; rush: 3 | 4 | 5 | 6 | 7;
  /** Extra rushers beyond the line, in priority order. */
  blitzers: BlitzToken[];
  /** Zone pressures: that end drops into coverage. */
  drop?: 'strongEnd' | 'weakEnd';
  /** Corners press at the line (man) or press and bail (zone). */
  press?: boolean;
  /** Post-snap safety rotation (c3): 'weak' spins the free safety down and the strong safety to the middle. */
  rotate?: 'strong' | 'weak';
  /** One free linebacker spies the quarterback. */
  spy?: boolean;
  family: 'coverage' | 'pressure';
  /** Library metadata (plan C): what the call is built to stop and the situations it fits. */
  stops?: ('run' | 'quick' | 'deep' | 'screen' | 'shortYardage' | 'playAction')[];
  fits?: DefSituation[];
  tags: ('blitz' | 'man' | 'zone')[];
}
export interface Library { formations: Formation[]; offense: OffensePlay[]; fronts: Front[]; defense: DefenseCall[] }

const BASE_SLOTS = ['QB', 'LT', 'LG', 'C', 'RG', 'RT'];

const SIDE_SWAP: Record<string, string> = { LT: 'RT', RT: 'LT', LG: 'RG', RG: 'LG' };
/** Mirror a formation left-right. Linemen keep their sides (the left tackle stays on the left), so their labels swap. */
export function mirrorFormation(f: Formation): Formation {
  return { ...f, slots: f.slots.map(s => ({ ...s, slot: SIDE_SWAP[s.slot] ?? s.slot, y: s.y === 0 ? 0 : -s.y })) };
}

export function validateLibrary(lib: Library): string[] {
  const errs: string[] = [];
  const formations = new Map(lib.formations.map(f => [f.id, f]));
  for (const f of lib.formations) {
    const slots = f.slots.map(s => s.slot).sort(), want = [...BASE_SLOTS, ...PERSONNEL_SLOTS[f.personnel]].sort();
    if (JSON.stringify(slots) !== JSON.stringify(want)) errs.push(`formation ${f.id}: slots ${slots} do not match personnel ${f.personnel}`);
    if (f.slots.filter(s => s.x > -1.1).length !== 7) errs.push(`formation ${f.id}: must have 7 on the line`);
    if (f.slots.some(s => s.x > -0.3)) errs.push(`formation ${f.id}: offside`);
    if (!f.family || !f.backfield) errs.push(`formation ${f.id}: family and backfield required`);
  }
  for (const p of lib.offense) {
    const f = formations.get(p.formationId);
    if (!f) { errs.push(`play ${p.id}: unknown formation ${p.formationId}`); continue; }
    const has = new Set(f.slots.map(s => s.slot));
    if (p.personnel && p.personnel !== f.personnel) errs.push(`play ${p.id}: personnel ${p.personnel} but formation is ${f.personnel}`);
    for (const b of p.beats ?? []) if (!(BEATS as readonly string[]).includes(b)) errs.push(`play ${p.id}: unknown beats ${b}`);
    for (const x of p.fits ?? []) if (!(OFF_SITUATIONS as readonly string[]).includes(x)) errs.push(`play ${p.id}: unknown fit ${x}`);
    if (p.kind === 'run' && (!p.run || !has.has(p.run.carrier))) errs.push(`play ${p.id}: run needs a carrier in the formation`);
    if (p.kind === 'pass') {
      if (!p.routes || Object.keys(p.routes).length < 2) errs.push(`play ${p.id}: pass needs at least 2 routes`);
      for (const [slot, r] of Object.entries(p.routes ?? {})) {
        if (!has.has(slot)) errs.push(`play ${p.id}: route for missing slot ${slot}`);
        if (!ROUTE_NAMES.includes(r!.route)) errs.push(`play ${p.id}: unknown route ${r!.route}`);
      }
      for (const r of p.reads ?? []) if (!p.routes?.[r]) errs.push(`play ${p.id}: read ${r} has no route`);
      if (!p.reads?.length) errs.push(`play ${p.id}: pass needs reads`);
      if (p.screen && !p.routes?.[p.screen.target]) errs.push(`play ${p.id}: screen target ${p.screen.target} has no route`);
    }
  }
  for (const fr of lib.fronts) {
    if (fr.slots.length !== 11) errs.push(`front ${fr.id}: needs 11 slots`);
    if (new Set(fr.slots.map(s => s.slot)).size !== fr.slots.length) errs.push(`front ${fr.id}: duplicate slots`);
    for (const s of fr.group === 'goalLine' ? ['CB1', 'CB2', 'FS'] : ['CB1', 'CB2', 'FS', 'SS']) if (!fr.slots.some(x => x.slot === s)) errs.push(`front ${fr.id}: missing ${s}`);
  }
  for (const d of lib.defense) {
    for (const x of d.fits ?? []) if (!(DEF_SITUATIONS as readonly string[]).includes(x)) errs.push(`call ${d.id}: unknown fit ${x}`);
    if (!lib.fronts.some(f => f.id === d.frontId)) errs.push(`call ${d.id}: unknown front ${d.frontId}`);
    for (const b of d.blitzers) if (!BLITZ_TOKENS.includes(b)) errs.push(`call ${d.id}: unknown rusher token ${b}`);
    if (d.rush < 3 || d.rush > 7) errs.push(`call ${d.id}: rusher count ${d.rush} out of range`);
  }
  return errs;
}

/** Where each run concept aims, for fakes (yards from the ball, + = formation strong side). */
export const FAKE_AIM: Record<RunConcept, number> = { insideZone: 1, outsideZone: 6, power: 2.8, duo: 0.5, counter: 2.8, trap: 1.5, iso: 1.8, toss: 8, draw: 1, sneak: 0.3, qbDraw: 1, dive: 0.9 };
