import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { generateLeague } from '@fgm/people';
import { simulateScrimmage } from '@fgm/sim';

export function scrimmageCommand(flag: (n: string) => string | undefined): void {
  const league = generateLeague(Number(flag('league-seed') ?? 7), Number(flag('teams') ?? 16) as 16 | 32);
  const home = flag('home') ?? league.teams[0].id, away = flag('away') ?? league.teams[1].id;
  const out = flag('out') ?? 'packages/viewer/public/recordings/scrimmage.json';
  const rec = simulateScrimmage({ league, homeId: home, awayId: away, seed: Number(flag('seed') ?? 1), drivesEach: Number(flag('drives') ?? 6) });
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(rec));
  const h = rec.home, a = rec.away, last = rec.plays.at(-1)!;
  console.log(`${h.city} ${h.nickname} ${last.scoreAfter.home}, ${a.city} ${a.nickname} ${last.scoreAfter.away} — ${rec.plays.length} plays`);
  for (const p of rec.plays) console.log(`  ${p.offense === 'home' ? h.abbreviation : a.abbreviation}  ${p.summary}`);
  console.error(`Wrote ${out}`);
}
