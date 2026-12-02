import { writeFileSync } from 'node:fs';
import { generateLeague } from '@fgm/people';
import { formatLeagueReport } from './report.js';

const args = process.argv.slice(2);
const flag = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const usage = 'Usage: npm run lab -- league --teams 16|32 --seed <number> [--json <path>]';

if (args[0] !== 'league') { console.error(usage); process.exit(1); }
const teams = Number(flag('teams') ?? 16), seed = Number(flag('seed') ?? 1);
if ((teams !== 16 && teams !== 32) || !Number.isInteger(seed)) { console.error(usage); process.exit(1); }
const league = generateLeague(seed, teams);
console.log(formatLeagueReport(league));
const out = flag('json');
if (out) { writeFileSync(out, JSON.stringify(league, null, 2)); console.error(`Wrote ${out}`); }
