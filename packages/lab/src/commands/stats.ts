import { playStats } from '@fgm/sim';

export async function statsCommand(flag: (n: string) => string | undefined): Promise<void> {
  const s = await playStats(Number(flag('plays') ?? 2000), Number(flag('seed') ?? 1));
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  console.log(`Plays: ${s.plays}`);
  console.log(`Rushing   ${s.rush.att} carries, ${s.rush.ypc.toFixed(2)} yd/carry, median ${s.rush.median}, stuffed ${pct(s.rush.stuffRate)}, 20+ ${pct(s.rush.long20Rate)}`);
  console.log(`Passing   ${s.pass.comp}/${s.pass.att} (${pct(s.pass.compRate)}), ${s.pass.ypa.toFixed(2)} yd/att, sacks ${pct(s.pass.sackRate)}, INT ${pct(s.pass.intRate)}, throwaways ${pct(s.pass.throwawayRate)}, scrambles ${pct(s.pass.scrambleRate)}`);
  console.log(`40+ yd TDs ${pct(s.long40TdRate)}; plays hitting the 12 s cap ${pct(s.timeoutRate)}`);
  console.log('Yards per play by call:'); for (const [k, v] of Object.entries(s.byPlay)) console.log(`  ${k.padEnd(16)} ${(v.yards / v.n).toFixed(1)} (${v.n})`);
  console.log('Target share:'); for (const [k, v] of Object.entries(s.targets)) console.log(`  ${k.padEnd(16)} ${Object.entries(v).map(([a, b]) => `${a} ${pct(b)}`).join(', ')}`);
}
