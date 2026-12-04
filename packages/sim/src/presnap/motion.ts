import type { Rng } from '@fgm/core';
import type { World } from '../engine.js';
import { ELIGIBLE, type Alignment } from '../playbook/align.js';
import type { OffensePlay } from '../playbook/schema.js';
import type { CoverAssignment } from '../rules/coverage.js';

/** Players at or in front of this local x are on the line of scrimmage (the tackles align at −0.9). */
export const ON_LINE_X = -0.95;
/** Pre-snap motion: one off-the-line player moves to `to` (play-local coordinates, after any flip) before the snap. */
export interface Motion { slot: string; kind: 'across' | 'in'; to: { x: number; y: number } }
/** When the mover leaves and arrives (seconds before the snap), and how far back an across motion arcs to pass behind the quarterback. */
export const MOTION_START = -1.8, MOTION_END = -0.15, ARC_X = -2.5;

const EDGE = 25.5;
/** Whether this slot may go in motion on this play: an eligible player who isn't the carrier, the fake back or the screen target; on a pass play one with a route, on a run a receiver. */
export function mayMove(play: OffensePlay, slot: string): boolean {
  if (!(ELIGIBLE as readonly string[]).includes(slot) || slot === play.run?.carrier || slot === play.screen?.target || (play.playAction && slot === 'RB')) return false;
  return play.kind === 'run' ? !['RB', 'FB'].includes(slot) : !!play.routes?.[slot];
}
/** A motion still allowed after an audible to `play` (an across motion only on a pass). */
export const motionStillValid = (m: Motion, play: OffensePlay) => mayMove(play, m.slot) && (m.kind === 'in' || play.kind === 'pass');
const clear = (to: { x: number; y: number }, off: Alignment[], slot: string) => off.every(a => a.slot === slot || Math.hypot(a.x - to.x, a.y - to.y) >= 1.2);

/**
 * The coordinator's motion call: with chance 0.15 + 0.45 × preference (never in the hurry-up), an eligible player off the line —
 * not the ball carrier, a play-action fake back or a screen target, and on a pass play one with a route — motions across the formation
 * (pass plays) or in toward the ball. Returns null when nobody can move cleanly.
 */
export function chooseMotion(rng: Rng, play: OffensePlay, off: Alignment[], losY: number, motionPref: number, hurry: boolean): Motion | null {
  if (hurry || !rng.chance(0.15 + 0.45 * motionPref / 100)) return null;
  const movers = off.filter(a => a.x < ON_LINE_X && mayMove(play, a.slot));
  if (!movers.length) return null;
  const a = movers[rng.int(0, movers.length - 1)], d = a.y - losY;
  const across = (): Motion | null => {
    if (play.kind !== 'pass' || Math.abs(d) < 3) return null;
    const to = { x: a.x, y: Math.max(-EDGE, Math.min(EDGE, losY - 0.6 * d)) };
    return clear(to, off, a.slot) ? { slot: a.slot, kind: 'across', to } : null;
  };
  const inward = (): Motion | null => {
    const left = Math.abs(d) - (4 + 3 * rng.next());
    if (left < 3) return null;
    const to = { x: a.x, y: losY + Math.sign(d) * left };
    return clear(to, off, a.slot) ? { slot: a.slot, kind: 'in', to } : null;
  };
  return rng.chance(0.5) ? across() ?? inward() : inward() ?? across();
}

const ease = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
/** Where the mover stands at pre-snap time t (from his formation spot `from` to `to`; an across motion arcs behind the quarterback). */
export function moverAt(m: Motion, from: { x: number; y: number }, t: number): { x: number; y: number } {
  const u = ease((t - MOTION_START) / (MOTION_END - MOTION_START));
  const arc = m.kind === 'across' ? (Math.min(from.x, ARC_X) - from.x) * Math.sin(Math.PI * u) : 0;
  return { x: from.x + (m.to.x - from.x) * u + arc, y: from.y + (m.to.y - from.y) * u };
}
/** Fraction of the way defenders have adjusted to the motion at pre-snap time t. */
export const adjustAt = (t: number) => ease((t - MOTION_START) / (MOTION_END - MOTION_START));

/** What the motion told the quarterback: 'man' when a man defender travelled with the mover (6+ yd across), otherwise 'zone'. */
export function motionTell(w: World): 'man' | 'zone' | null {
  const m = (w.shared.presnap as { motion: Motion | null } | undefined)?.motion;
  if (!m) return null;
  const cover = (w.shared.cover ?? {}) as Record<string, CoverAssignment>, pre = (w.shared.preDef ?? {}) as Record<string, { x: number; y: number }>;
  const man = Object.entries(cover).find(([, c]) => c.kind === 'man' && c.target === m.slot)?.[0];
  const d = man ? w.byId.get(`D:${man}`) : undefined;
  return d && pre[man!] && Math.abs(d.y - pre[man!].y) >= 6 ? 'man' : 'zone';
}
