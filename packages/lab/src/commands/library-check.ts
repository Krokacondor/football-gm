import { LIBRARY, smokeLibrary } from '@fgm/sim';

/** Run every library play and call; print a per-family table and exit 1 on any failure. */
export async function libraryCheckCommand(flag: (n: string) => string | undefined): Promise<void> {
  const seed = Number(flag('seed') ?? 1), opponents = Number(flag('opponents') ?? 3);
  const rep = await smokeLibrary(LIBRARY, { offense: 'all', defense: 'all', opponents, seed }, (d, t) => process.stderr.write(`\r${d}/${t} plays`));
  process.stderr.write('\n');
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`.padStart(7);
  console.log(`Library: ${LIBRARY.offense.length} offensive plays, ${LIBRARY.defense.length} defensive calls; ${rep.runs} runs`);
  console.log(`${'family'.padEnd(14)}${'n'.padStart(6)}${'yd/play'.padStart(9)}${'comp'.padStart(8)}${'sack'.padStart(8)}${'timeout'.padStart(8)}`);
  for (const [f, s] of Object.entries(rep.byFamily).sort()) {
    const drop = s.att + s.sacks;
    console.log(`${f.padEnd(14)}${String(s.n).padStart(6)}${(s.yards / s.n).toFixed(1).padStart(9)} ${s.att ? pct(s.comp / s.att) : '      -'} ${s.att ? pct(s.sacks / drop) : '      -'} ${pct(s.timeouts / s.n)}`);
  }
  console.log(`failures: ${rep.failures.length}`);
  for (const f of rep.failures.slice(0, 20)) console.log(`  ${f.playId} vs ${f.callId} (seed ${f.seed}): ${f.error}`);
  if (rep.failures.length) process.exit(1);
}
