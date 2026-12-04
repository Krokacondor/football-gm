import { cpus } from 'node:os';
import { Worker } from 'node:worker_threads';
import type { GameMeasure } from '@fgm/sim';
import type { UnitJob, UnitResult } from './worker.js';

/** One work unit: `weeks` of one league's season (32 teams unless `teams` says 16). */
export interface CalUnit { leagueSeed: number; weeks: number; teams?: 16 | 32 }
export interface CalRun { units: CalUnit[]; seed: number; workers?: number; tweak?: string }
export interface CalResult { units: UnitResult[]; measures: GameMeasure[]; timing: { p50: number; p95: number; max: number; games: number } }

export const GAMES_PER_SEASON = 272;
/** Games for a gate run: FGM_CAL_GAMES, default 8 seasons. */
export const gamesToRun = (): number => Number(process.env.FGM_CAL_GAMES ?? 8 * GAMES_PER_SEASON);
/** Weeks per unit for a gate run: FGM_CAL_WEEKS, default 17 (whole seasons; season leaders need them). Fewer weeks spread a run over more workers. */
export const weeksPerUnit = (): number => Math.max(1, Math.min(17, Number(process.env.FGM_CAL_WEEKS ?? 17)));
/** Units of `weeks` weeks of 32-team leagues (league seeds 1, 2, …), the last cut short to cover `games`. */
export function planUnits(games: number, weeks = 17): CalUnit[] {
  const out: CalUnit[] = [], per = 16 * weeks;
  for (let left = games, s = 1; left > 0; s++, left -= per) out.push({ leagueSeed: s, weeks: left >= per ? weeks : Math.ceil(left / 16) });
  return out;
}
const quantile = (xs: number[], q: number) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };

/** Play the units on a pool of worker threads; results come back in unit order, so the numbers never depend on the worker count. */
export async function runCalibration(r: CalRun): Promise<CalResult> {
  const n = Math.max(1, Math.min(r.workers ?? Math.max(1, cpus().length - 4), r.units.length));
  const jobs: UnitJob[] = r.units.map(u => ({ teams: 32, ...u, seed: r.seed, tweak: r.tweak })), results: UnitResult[] = new Array(jobs.length);
  let nextJob = 0;
  await Promise.all(Array.from({ length: n }, () => new Promise<void>((resolve, reject) => {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { execArgv: ['--import', 'tsx'], workerData: { calibrationWorker: true } });
    let current = -1;
    const feed = () => { if (nextJob < jobs.length) { current = nextJob++; w.postMessage(jobs[current]); } else { w.postMessage(null); } };
    w.on('message', (m: UnitResult | 'ready') => { if (m !== 'ready') results[current] = m; feed(); });
    w.on('error', reject);
    w.on('exit', code => (code === 0 || results.every(Boolean) ? resolve() : reject(new Error(`calibration worker exited with ${code}`))));
  })));
  const seconds = results.flatMap(u => u.seconds);
  return { units: results, measures: results.flatMap(u => u.measures), timing: { p50: quantile(seconds, 0.5), p95: quantile(seconds, 0.95), max: Math.max(0, ...seconds), games: seconds.length } };
}
