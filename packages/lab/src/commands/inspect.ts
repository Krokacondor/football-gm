import { generateLeague } from '@fgm/people';
import { CORE_LIBRARY, LIBRARY, simulatePlay } from '@fgm/sim';

export function inspectCommand(flag: (n: string) => string | undefined): void {
  const L = generateLeague(Number(flag('league-seed') ?? 7), 16);
  // Plan B ids (dagger-trips, c3-sky) use the core library; plan C ids (gun-trips/dagger, nickel-425/c3) use the full library.
  const pid = flag('play') ?? 'dagger-trips', cid = flag('call') ?? 'c3-sky', lib = pid.includes('/') || cid.includes('/') ? LIBRARY : CORE_LIBRARY;
  const play = lib.offense.find(p => p.id === pid), call = lib.defense.find(d => d.id === cid);
  if (!play || !call) { console.error(`Unknown play or call. Try e.g. --play gun-trips/dagger --call nickel-425/c3 (full library: ${LIBRARY.offense.length} plays, ${LIBRARY.defense.length} calls).`); process.exit(1); }
  const r = simulatePlay({ offense: L.teams[0], defense: L.teams[1], play, call, flip: flag('flip') === 'true', losX: 30, losY: 0, down: 1, distance: 10, fatigue: new Map(), library: lib, seed: Number(flag('seed') ?? 1) });
  console.log(`${play.name} vs ${call.name}: ${r.outcome.end}, ${r.outcome.yards} yards (dead at ${r.deadAt.toFixed(2)} s)`);
  for (const c of r.checks) console.log(`  ${c.t.toFixed(2).padStart(5)}s ${c.ok ? '✓' : '✗'} ${c.kind.padEnd(12)} ${c.actors.join(' vs ').padEnd(16)} ${c.outcome}`);
}
