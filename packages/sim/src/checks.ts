import type { Rng } from '@fgm/core';

export type CheckKind = 'passBlock' | 'runBlock' | 'shed' | 'release' | 'routeBreak' | 'read' | 'pressureFeel' | 'runLane' | 'throw' | 'catch' | 'tackle' | 'fumble' | 'mesh' | 'decision' | 'recovery' | 'block' | 'penalty' | 'recognition' | 'breakTackle' | 'pilePush';
export interface Check { t: number; kind: CheckKind; actors: string[]; inputs: Record<string, number>; chance?: number; margin?: number; outcome: string; ok: boolean }

export class CheckLog {
  readonly items: Check[] = [];
  constructor(private readonly clock: () => number) {}
  add(c: Omit<Check, 't'>): Check { const full = { t: Math.round(this.clock() * 100) / 100, ...c }; this.items.push(full); return full; }
}

export const logistic = (x: number, scale: number): number => 1 / (1 + Math.exp(-x / scale));
/** The single opposed-contest curve: rating difference plus seeded noise. */
/**
 * A rating edge in a contest, saturating (plan E task 10): about the raw difference within ±10, bending to at most ±EDGE_SPAN, so
 * a player rated 99 across the board stops running away from ordinary opponents (a 9.6-yd-a-carry back, 30-sack rushers before).
 */
export const EDGE_SPAN = 20;
export const ratingEdge = (d: number, span = EDGE_SPAN): number => span * Math.tanh(d / span);
/** Pass blocking bends later (span 30): an elite rusher is still capped, but a terrible line must still fold fast. */
export const PASS_EDGE_SPAN = 45;   // plan E task 11: 30 flattened a +10 line to −3.5% sacks (1.3 SE); 45 gives −8.4% (3.2 SE)
export const opposed = (rng: Rng, a: number, b: number, noiseSd: number): number => a - b + rng.normal(0, noiseSd);
export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
