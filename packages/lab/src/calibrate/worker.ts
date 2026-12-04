import { performance } from 'node:perf_hooks';
import { parentPort, workerData } from 'node:worker_threads';
import { generateLeague, overall, type League } from '@fgm/people';
import { measureGame, runSeason, type GameMeasure } from '@fgm/sim';
import { applyTweak } from './tweaks.js';

export interface UnitJob { leagueSeed: number; weeks: number; teams: 16 | 32; seed: number; tweak?: string }
export interface UnitResult { leagueSeed: number; measures: GameMeasure[]; strengths: Record<string, number>; seconds: number[]; complete: boolean }

/** Pregame team strength: the mean overall of its depth-chart starters on offense and defense. */
export function strengths(L: League): Record<string, number> {
  return Object.fromEntries(L.teams.map(t => {
    const ids = new Set([...Object.values(t.depth.offense), ...Object.values(t.depth.defense)].map(x => x[0]));
    const ps = t.players.filter(p => ids.has(p.id));
    return [t.id, ps.reduce((a, p) => a + overall(p.ratings, p.position), 0) / Math.max(1, ps.length)];
  }));
}

/** Weeks of one league's season, each game reduced to its measures as soon as it is played. */
export async function runUnit(job: UnitJob): Promise<UnitResult> {
  const league = applyTweak(generateLeague(job.leagueSeed, job.teams), job.tweak), measures: GameMeasure[] = [], seconds: number[] = [];
  let last = performance.now();
  await runSeason({ league, weeks: job.weeks, seed: job.seed * 1000 + job.leagueSeed, preseasonWeeks: 0, onGame: g => {
    const now = performance.now(); seconds.push((now - last) / 1000); measures.push(measureGame(g)); last = performance.now();
  } });
  return { leagueSeed: job.leagueSeed, measures, strengths: strengths(league), seconds, complete: job.weeks >= 17 && job.teams === 32 };
}

if (parentPort && workerData?.calibrationWorker) {
  const port = parentPort;
  port.on('message', async (job: UnitJob | null) => { if (!job) { port.close(); return; } port.postMessage(await runUnit(job)); });
  port.postMessage('ready');
}
