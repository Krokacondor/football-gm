import { writeFileSync } from 'node:fs';
import { generateLeague } from '@fgm/people';
import { inspectCommand } from './commands/inspect.js';
import { libraryCheckCommand } from './commands/library-check.js';
import { scrimmageCommand } from './commands/scrimmage.js';
import { statsCommand } from './commands/stats.js';
import { formatLeagueReport } from './report.js';

const args = process.argv.slice(2);
const flag = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const usage = [
  'Usage:',
  '  npm run lab -- league --teams 16|32 --seed <n> [--json <path>]',
  '  npm run lab -- scrimmage [--league-seed 7] [--home T01 --away T02] [--seed 1] [--drives 6] [--out packages/viewer/public/recordings/scrimmage.json]',
  '  npm run lab -- stats [--plays 2000] [--seed 1]',
  '  npm run lab -- inspect [--play dagger-trips] [--call c3-sky] [--seed 1] [--flip true]',
  '  npm run lab -- library-check [--seed 1] [--opponents 3]',
].join('\n');

switch (args[0]) {
  case 'league': {
    const teams = Number(flag('teams') ?? 16), seed = Number(flag('seed') ?? 1);
    if ((teams !== 16 && teams !== 32) || !Number.isInteger(seed)) { console.error(usage); process.exit(1); }
    const league = generateLeague(seed, teams);
    console.log(formatLeagueReport(league));
    const out = flag('json'); if (out) { writeFileSync(out, JSON.stringify(league, null, 2)); console.error(`Wrote ${out}`); }
    break;
  }
  case 'scrimmage': scrimmageCommand(flag); break;
  case 'stats': await statsCommand(flag); break;
  case 'inspect': inspectCommand(flag); break;
  case 'library-check': await libraryCheckCommand(flag); break;
  default: console.error(usage); process.exit(1);
}
