import { generateLeague } from '@fgm/people';
import { d2Stats, playStats, simulateGame } from '@fgm/sim';

export async function statsCommand(flag: (n: string) => string | undefined): Promise<void> {
  const s = await playStats(Number(flag('plays') ?? 2000), Number(flag('seed') ?? 1));
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  console.log(`Plays: ${s.plays}`);
  console.log(`Rushing   ${s.rush.att} carries, ${s.rush.ypc.toFixed(2)} yd/carry, median ${s.rush.median}, stuffed ${pct(s.rush.stuffRate)}, 20+ ${pct(s.rush.long20Rate)}`);
  console.log(`Passing   ${s.pass.comp}/${s.pass.att} (${pct(s.pass.compRate)}), ${s.pass.ypa.toFixed(2)} yd/att, sacks ${pct(s.pass.sackRate)}, INT ${pct(s.pass.intRate)}, throwaways ${pct(s.pass.throwawayRate)}, scrambles ${pct(s.pass.scrambleRate)}`);
  console.log(`40+ yd TDs ${pct(s.long40TdRate)}; plays hitting the 12 s cap ${pct(s.timeoutRate)}`);
  console.log('Yards per play by call:'); for (const [k, v] of Object.entries(s.byPlay)) console.log(`  ${k.padEnd(16)} ${(v.yards / v.n).toFixed(1)} (${v.n})`);
  console.log('Target share:'); for (const [k, v] of Object.entries(s.targets)) console.log(`  ${k.padEnd(16)} ${Object.entries(v).map(([a, b]) => `${a} ${pct(b)}`).join(', ')}`);
  // Per-game pre-snap, injury and adjustment rates over real games (plan D2).
  const games = Number(flag('games') ?? 6), L = generateLeague(Number(flag('league-seed') ?? 7), 16), gs = [];
  for (let k = 0; k < games; k++) { gs.push(simulateGame({ league: L, homeId: L.teams[k % 16].id, awayId: L.teams[(k + 5) % 16].id, seed: Number(flag('seed') ?? 1) * 1000 + k })); await new Promise(r => setImmediate(r)); }
  const d = d2Stats(gs);
  console.log(`Games: ${d.games} (${d.snaps} snaps)`);
  console.log(`  injuries ${d.injuries.toFixed(1)}/game · illegal motion or shift ${d.illegalMotion.toFixed(2)}/game · adjustments ${d.adjustments.toFixed(1)}/game`);
  console.log(`  motion ${pct(d.motion)} · disguise ${pct(d.disguise)} · QB audibles ${pct(d.audibles)} · defensive checks ${pct(d.defChecks)} · alerts ${pct(d.alerts)} (${pct(d.alertsCorrect)} correct)`);
}
