import { generateLeague } from '@fgm/people';
import { CORE_LIBRARY, simulatePlay } from '@fgm/sim';

export function inspectCommand(flag: (n: string) => string | undefined): void {
  const L = generateLeague(Number(flag('league-seed') ?? 7), 16);
  const play = CORE_LIBRARY.offense.find(p => p.id === (flag('play') ?? 'dagger-trips')), call = CORE_LIBRARY.defense.find(d => d.id === (flag('call') ?? 'c3-sky'));
  if (!play || !call) { console.error(`Unknown play or call. Plays: ${CORE_LIBRARY.offense.map(p => p.id).join(', ')}. Calls: ${CORE_LIBRARY.defense.map(d => d.id).join(', ')}.`); process.exit(1); }
  const r = simulatePlay({ offense: L.teams[0], defense: L.teams[1], play, call, flip: flag('flip') === 'true', losX: 30, losY: 0, down: 1, distance: 10, fatigue: new Map(), library: CORE_LIBRARY, seed: Number(flag('seed') ?? 1) });
  console.log(`${play.name} vs ${call.name}: ${r.outcome.end}, ${r.outcome.yards} yards (dead at ${r.deadAt.toFixed(2)} s)`);
  for (const c of r.checks) console.log(`  ${c.t.toFixed(2).padStart(5)}s ${c.ok ? '✓' : '✗'} ${c.kind.padEnd(12)} ${c.actors.join(' vs ').padEnd(16)} ${c.outcome}`);
}
