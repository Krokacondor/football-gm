import { createRng } from '@fgm/core';
import type { Coach } from '@fgm/people';
import { buildWorld, type PlayInput } from '../play.js';
import { frontOf } from '../playbook/core.js';
import type { Front, Shell } from '../playbook/schema.js';
import { prepareCoverage } from '../brains/coverage.js';
import { rushersFor } from '../rules/protection.js';
import type { Alignment } from '../playbook/align.js';
import { DB_ROLES, shownShell } from './disguise.js';
import { motionTell, type Motion } from './motion.js';
import { boxBlockers, boxCount, coverageRead, protectionId } from './recognize.js';
import { ELIGIBLE } from '../playbook/align.js';
import { effective } from '../ratings.js';
import { signalCaller, type DefensePreSnap } from './defense.js';
import type { Actor } from '../actors.js';

/**
 * Everything settled before the snap, decided once and replayed by the play: the offense's motion, the defense's disguise (the shell it
 * shows), the quarterback's coverage read, a blitzer the protection missed, an audible, and the defense's own checks and alerts.
 */
export interface PreSnap {
  motion: Motion | null; shown: Shell | null; read: { ok: boolean; margin: number } | null; protectionMiss: string | null;
  audible: { from: string; to: string } | null; defense: DefensePreSnap | null;
  /** What the line looked like (for the audible and the defense's checks): box, blockers, pass protectors, the quarterback's awareness. */
  look?: { box: number; blockers: number; protectors: number; qbAwareness: number; strengthMoved: boolean; caller: Actor };
}
export const noPreSnap = (): PreSnap => ({ motion: null, shown: null, read: null, protectionMiss: null, audible: null, defense: null });

export interface PreSnapOptions { motion: Motion | null; disguise: boolean; dc: Coach; seed: number }

/**
 * Build the look at the line and run the pre-snap checks on it: whether a disguise actually shows something different (a DB 2+ yd from
 * his real spot), the quarterback's coverage read (helped by a motion tell) and, against a blitz, the protection call.
 */
export function preSnap(i: PlayInput, o: PreSnapOptions): PreSnap {
  let shown: Shell | null = o.disguise ? shownShell(i.call) : null;
  const honest = buildWorld({ ...i, presnap: { ...noPreSnap(), motion: o.motion } });
  let w = honest;
  if (shown) {
    const look = buildWorld({ ...i, presnap: { ...noPreSnap(), motion: o.motion, shown } });
    const moved = look.actors.some(a => a.side === 'D' && Math.hypot(a.x - honest.byId.get(a.id)!.x, a.y - honest.byId.get(a.id)!.y) >= 2);
    if (moved) w = look; else shown = null;
  }
  prepareCoverage(w);
  const front = w.shared.front as Front, role = (slot: string) => front.slots.find(s => s.slot === slot)?.role ?? '';
  const defs = w.actors.filter(a => a.side === 'D'), rng = createRng(o.seed).fork('presnap-checks');
  const qb = w.byId.get('O:QB')!, center = w.byId.get('O:C')!;
  const read = coverageRead(rng, qb, defs.filter(d => DB_ROLES.has(role(d.slot))), o.dc, !!shown, motionTell(w));
  let protectionMiss: string | null = null;
  if (i.play.kind === 'pass' && !i.play.screen && i.call.blitzers.length && !protectionId(rng, center, qb, defs.filter(d => role(d.slot) === 'LB'), o.dc, i.call, !!shown)) {
    const rushers = rushersFor(i.call, frontOf(i.library, i.call, 'NT' in i.defense.depth.defense), w.shared.defAlign as Alignment[], i.losY);
    protectionMiss = rushers.at(-1) ?? null;
  }
  const protectors = 5 + w.actors.filter(a => a.side === 'O' && (ELIGIBLE as readonly string[]).includes(a.slot) && !i.play.routes?.[a.slot] && a.slot !== i.play.run?.carrier).length;
  // Formation strength (the side with more receivers off the ball) before and after the motion.
  const pre = w.shared.preOff as Record<string, { x: number; y: number }>, side = (y: (a: { slot: string; y: number }) => number) =>
    Math.sign(w.actors.filter(a => a.side === 'O' && (ELIGIBLE as readonly string[]).includes(a.slot) && a.slot !== 'QB').reduce((s, a) => s + Math.sign(Math.abs(y(a) - i.losY) >= 2 ? y(a) - i.losY : 0), 0));
  const after = side(a => a.y), strengthMoved = o.motion?.kind === 'across' && after !== 0 && after !== side(a => pre[a.slot]?.y ?? a.y) && after === Math.sign(o.motion.to.y - i.losY);
  const look = { box: boxCount(w), blockers: boxBlockers(w), protectors, qbAwareness: effective(qb, 'awareness', { tags: w.tags }), strengthMoved, caller: signalCaller(defs, front) };
  return { motion: o.motion, shown, read, protectionMiss, audible: null, defense: i.presnap?.defense ?? null, look };
}
