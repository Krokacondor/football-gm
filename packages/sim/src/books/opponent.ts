import type { Coach } from '@fgm/people';
import type { Personnel } from '../playbook/schema.js';
import { defenseTaste, offenseTaste } from './taste.js';

/** What a staff expects from an opponent: rates 0…1 for each side's tendencies. */
export interface OpponentReport {
  offense: { passRate: number; deepRate: number; screenRate: number; personnel: Partial<Record<Personnel, number>> };
  defense: { blitzRate: number; manRate: number; lightBoxRate: number };
}
/** Per-play call counts and successes, keyed by play id. */
export type UsageSummary = Record<string, { calls: number; successes: number }>;

/** A successful play: 40% of the distance on 1st down, 60% on 2nd, all of it on 3rd and 4th. */
export const isSuccess = (down: number, distance: number, gain: number): boolean => gain >= distance * (down <= 1 ? 0.4 : down === 2 ? 0.6 : 1);

/** Week-1 tendencies, estimated from the opposing coordinators' preferences (there is no film yet). */
export function reportFromCoach(oc: Coach, dc: Coach): OpponentReport {
  const p = oc.preferences, d = dc.preferences, t = offenseTaste(oc), dt = defenseTaste(dc);
  const raw: Partial<Record<Personnel, number>> = { '11': 0.55, '12': 0.18 + 0.1 * t.heavy, '21': 0.1 + 0.06 * t.heavy, '10': 0.05 + 0.05 * t.spread, '13': 0.03 + 0.03 * t.heavy };
  for (const k of Object.keys(raw) as Personnel[]) raw[k] = Math.max(0.01, raw[k]!);
  const sum = Object.values(raw).reduce((a, b) => a + b!, 0)!;
  return {
    offense: { passRate: p.passRate, deepRate: 0.08 + 0.14 * p.deepShots / 100, screenRate: 0.05 + 0.04 * (t.screen + 1), personnel: Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v! / sum])) },
    defense: { blitzRate: 0.12 + 0.3 * d.blitz / 100, manRate: d.manShare, lightBoxRate: Math.max(0.1, Math.min(0.9, 0.5 + 0.2 * dt.light)) },
  };
}
