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
export const opposed = (rng: Rng, a: number, b: number, noiseSd: number): number => a - b + rng.normal(0, noiseSd);
export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
