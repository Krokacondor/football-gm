import { createRng } from '@fgm/core';
import type { Coach } from '@fgm/people';
import { frontOf } from '../playbook/core.js';
import { CALL_TEMPLATES } from '../playbook/library/calls.js';
import { PASS_CONCEPTS } from '../playbook/library/pass.js';
import { RUN_CONCEPTS } from '../playbook/library/run.js';
import type { DefenseCall, Library, OffensePlay } from '../playbook/schema.js';

/** A coordinator's hidden offensive leanings, each −1…1. Never shown, never labelled. */
export interface OffenseTaste { pass: number; deep: number; quick: number; playAction: number; screen: number; under: number; heavy: number; spread: number;
  zone: number; gap: number; motion: number; concept: Record<string, number> }
/** A coordinator's hidden defensive leanings, each −1…1, and the front family they build from. */
export interface DefenseTaste { blitz: number; man: number; press: number; light: number; spy: number; scheme: '4-3' | '3-4'; template: Record<string, number> }

/** A coach's private seed key: id plus generated identity, so the same roster slot in another league gets different hidden leanings. */
export const coachKey = (c: Coach): string => `${c.id}:${c.firstName} ${c.lastName}:${c.age}:${JSON.stringify(c.preferences)}`;
const clamp1 = (v: number) => Math.max(-1, Math.min(1, v));
const pref = (v: number) => clamp1((v - 50) / 30);

export function offenseTaste(c: Coach): OffenseTaste {
  const p = c.preferences, rng = createRng(0).fork(`taste:${coachKey(c)}`), n = (sd: number) => clamp1(rng.normal(0, sd));
  const heavy = n(0.5), zone = n(0.5);
  return {
    pass: clamp1((p.passRate - 0.55) * 4), deep: clamp1(pref(p.deepShots) * 0.75 + pref(p.aggression) * 0.35), quick: pref(p.tempo), playAction: pref(p.playAction), motion: pref(p.motion),
    under: n(0.5), heavy, spread: clamp1(-heavy * 0.5 + rng.normal(0, 0.4)), zone, gap: clamp1(-zone * 0.5 + rng.normal(0, 0.4)), screen: n(0.5),
    concept: Object.fromEntries([...PASS_CONCEPTS, ...RUN_CONCEPTS].map(k => [k.id, clamp1(rng.normal(0, 0.6))])),
  };
}

export function defenseTaste(c: Coach): DefenseTaste {
  const p = c.preferences, rng = createRng(0).fork(`taste:${coachKey(c)}`), n = (sd: number) => clamp1(rng.normal(0, sd));
  return { blitz: pref(p.blitz), man: clamp1((p.manShare - 0.5) * 3.3), press: n(0.5), light: n(0.5), spy: n(0.5), scheme: c.defensiveFront,
    template: Object.fromEntries(CALL_TEMPLATES.map(t => [t.id, clamp1(rng.normal(0, 0.6))])) };
}

const HEAVY = ['13', '21', '22', '23'], LIGHT = ['10', '01', '00'], ZONE = ['insideZone', 'outsideZone', 'duo', 'toss', 'draw', 'qbDraw'], GAP = ['power', 'counter', 'trap', 'iso', 'dive', 'sneak'];
const MOTION = ['bunch', 'trips'];

/** Log-weight every coordinator adds to running-back screens: most NFL screens go to backs (plan E). */
export const RB_SCREEN_LEAN = 0.3;
/** How much a coordinator likes a play or call: a weighted sum of their hidden tastes. */
export function tasteScore(play: OffensePlay | DefenseCall, taste: OffenseTaste | DefenseTaste, lib: Library): number {
  if ('formationId' in play) {
    const t = taste as OffenseTaste, f = lib.formations.find(x => x.id === play.formationId)!, fam = play.family;
    let s = play.kind === 'pass' ? t.pass : -t.pass;
    if (fam === 'vertical' || fam === 'max' || play.tags.includes('deep')) s += t.deep * 0.6;
    if (fam === 'quick') s += t.quick * 0.6;
    if (fam === 'playAction') s += t.playAction * 0.8;
    if (fam === 'screen') s += t.screen * 0.6;
    if (play.screen?.kind === 'rb') s += RB_SCREEN_LEAN;   // the back is the staple screen target (plan E)
    s += (f.under ? 1 : -1) * t.under * 0.4;
    if (HEAVY.includes(f.personnel)) s += t.heavy * 0.6;
    if (LIGHT.includes(f.personnel)) s += t.spread * 0.6;
    if (play.run) s += ZONE.includes(play.run.concept) ? t.zone * 0.5 : GAP.includes(play.run.concept) ? t.gap * 0.5 : 0;
    if (MOTION.includes(f.family)) s += t.motion * 0.4;
    return s + (t.concept[play.conceptId ?? ''] ?? 0) * 0.8;
  }
  const t = taste as DefenseTaste, front = frontOf(lib, play), tpl = play.id.split('/')[1] ?? play.id;
  let s = play.family === 'pressure' ? t.blitz : -t.blitz * 0.5;
  s += play.tags.includes('man') ? t.man : -t.man * 0.5;
  if (play.press) s += t.press * 0.5;
  if (front.group === 'nickel' || front.group === 'dime') s += t.light * 0.5; else if (front.group === 'base') s -= t.light * 0.3;
  if (play.spy) s += t.spy * 0.4;
  return s + (t.template[tpl] ?? 0) * 0.8;
}
