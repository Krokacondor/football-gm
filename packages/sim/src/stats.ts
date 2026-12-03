import { createRng } from '@fgm/core';
import { generateLeague, type Team } from '@fgm/people';
import { callCoreDefense, callCoreOffense } from './calls.js';
import { CORE_LIBRARY } from './playbook/core.js';
import { simulatePlay } from './play.js';

export interface StatsSummary {
  plays: number;
  rush: { att: number; ypc: number; long20Rate: number; stuffRate: number; median: number };
  pass: { dropbacks: number; att: number; comp: number; compRate: number; ypa: number; sackRate: number; intRate: number; throwawayRate: number; scrambleRate: number };
  targets: Record<string, Record<string, number>>;
  long40TdRate: number; timeoutRate: number;
  byPlay: Record<string, { n: number; yards: number }>;
}

/** Run n neutral-situation plays between generated teams and summarise. Yields to the event loop every 50 plays. */
export async function playStats(n: number, seed: number, tweak: (t: Team) => Team = t => t): Promise<StatsSummary> {
  const L = generateLeague(seed, 16), rng = createRng(seed * 31 + 7);
  const teams = L.teams.map(tweak);
  const coach = (t: Team, role: 'OC' | 'DC') => L.coaches.find(c => c.id === t.coachIds[role])!.preferences;
  const rushes: number[] = []; let dropbacks = 0, att = 0, comp = 0, passYards = 0, sacks = 0, ints = 0, throwaways = 0, scrambles = 0, long40 = 0, timeouts = 0;
  const targets: Record<string, Record<string, number>> = {}, byPlay: StatsSummary['byPlay'] = {};
  for (let i = 0; i < n; i++) {
    if (i % 50 === 0) await new Promise<void>(r => setImmediate(r));
    const a = rng.int(0, teams.length - 1); let b = rng.int(0, teams.length - 2); if (b >= a) b++;
    const off = teams[a], def = teams[b], losY = rng.pick([-3.08, 0, 3.08]);
    const oc = callCoreOffense(rng, coach(off, 'OC'), 1, 10, CORE_LIBRARY, losY), dc = callCoreDefense(rng, coach(def, 'DC'), 1, 10, CORE_LIBRARY);
    const r = simulatePlay({ offense: off, defense: def, play: oc.play, call: dc, flip: oc.flip, losX: 30, losY, down: 1, distance: 10, fatigue: new Map(), library: CORE_LIBRARY, seed: rng.int(1, 2 ** 31) });
    const o = r.outcome;
    (byPlay[oc.play.id] ??= { n: 0, yards: 0 }).n++; byPlay[oc.play.id].yards += o.yards;
    if (r.deadAt >= 12) timeouts++;
    if (o.end === 'touchdown' && o.yards >= 40) long40++;
    if (oc.play.kind === 'run') { if (o.stats.rushAtt) rushes.push(o.yards); continue; }
    dropbacks++;
    if (o.stats.sack) { sacks++; continue; }
    if (o.end === 'throwaway') { throwaways++; att++; continue; }
    if (r.events.some(e => e.kind === 'scramble')) { scrambles++; continue; }
    if (o.stats.passAtt) {
      att++; if (o.stats.completion) { comp++; passYards += o.yards; } if (o.stats.int) ints++;
      const t = r.events.find(e => e.kind === 'throw')?.actor;
      if (t && Object.keys(oc.play.routes ?? {}).length >= 4) { const slot = t.split(':')[1]; (targets[oc.play.id] ??= {})[slot] = ((targets[oc.play.id] ??= {})[slot] ?? 0) + 1; }
    }
  }
  for (const k of Object.keys(targets)) { const tot = Object.values(targets[k]).reduce((x, y) => x + y, 0); for (const s of Object.keys(targets[k])) targets[k][s] /= tot; }
  const sorted = [...rushes].sort((x, y) => x - y);
  return {
    plays: n,
    rush: { att: rushes.length, ypc: rushes.reduce((x, y) => x + y, 0) / Math.max(1, rushes.length), long20Rate: rushes.filter(x => x >= 20).length / Math.max(1, rushes.length),
      stuffRate: rushes.filter(x => x <= 0).length / Math.max(1, rushes.length), median: sorted[Math.floor(sorted.length / 2)] ?? 0 },
    pass: { dropbacks, att, comp, compRate: comp / Math.max(1, att - throwaways), ypa: passYards / Math.max(1, att), sackRate: sacks / Math.max(1, dropbacks),
      intRate: ints / Math.max(1, att), throwawayRate: throwaways / Math.max(1, dropbacks), scrambleRate: scrambles / Math.max(1, dropbacks) },
    targets, long40TdRate: long40 / n, timeoutRate: timeouts / n, byPlay,
  };
}
