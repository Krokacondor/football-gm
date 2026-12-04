import { writeFileSync } from 'node:fs';
import { generateLeague } from '@fgm/people';
import { calibrateCommand } from './commands/calibrate.js';
import { gameCommand, seasonCommand } from './commands/game.js';
import { inspectCommand } from './commands/inspect.js';
import { libraryCheckCommand } from './commands/library-check.js';
import { compareReport, playbookCommand } from './commands/playbook.js';
import { scrimmageCommand } from './commands/scrimmage.js';
import { statsCommand } from './commands/stats.js';
import { formatLeagueReport } from './report.js';

const args = process.argv.slice(2);
const flag = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const usage = [
  'Usage:',
  '  npm run lab -- league --teams 16|32 --seed <n> [--json <path>]',
  '  npm run lab -- scrimmage [--league-seed 7] [--home T01 --away T02] [--seed 1] [--drives 6] [--out packages/viewer/public/recordings/scrimmage.json]',
  '  npm run lab -- game [--seed 7] [--home ABBR --away ABBR] [--lean-home run|pass] [--lean-away run|pass] [--weather dome|clear|rain|snow|wind] [--preseason] [--out packages/viewer/public/recordings/game.json]',
  '  npm run lab -- season [--seed 7] [--weeks 3]',
  '  npm run lab -- stats [--plays 2000] [--seed 1] [--games 6]',
  '  npm run calibrate -- [--games 2176] [--weeks 17] [--workers N] [--tweak id] [--sensitivity] [--traits] [--title text] [--out docs/calibration/<date>-<engine>.md]',
  '  npm run lab -- inspect [--play dagger-trips] [--call c3-sky] [--seed 1] [--flip true]',
  '  npm run lab -- library-check [--seed 1] [--opponents 3]',
  '  npm run lab -- playbook [--seed 7] [--team ABBR] [--vs ABBR]',
  '  npm run lab -- playbooks [--seed 7]',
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
  case 'game': gameCommand(flag); break;
  case 'season': await seasonCommand(flag); break;
  case 'stats': await statsCommand(flag); break;
  case 'calibrate': await calibrateCommand(flag, args); break;
  case 'inspect': inspectCommand(flag); break;
  case 'library-check': await libraryCheckCommand(flag); break;
  case 'playbook': playbookCommand(generateLeague(Number(flag('seed') ?? 7), 16), flag); break;
  case 'playbooks': console.log(compareReport(generateLeague(Number(flag('seed') ?? 7), 16)).text); break;
  default: console.error(usage); process.exit(1);
}
