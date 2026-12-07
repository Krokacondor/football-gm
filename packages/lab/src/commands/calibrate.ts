import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { ENGINE_VERSION } from '@fgm/sim';
import { formatReport, gradeRun } from '../calibrate/report.js';
import { planUnits, runCalibration } from '../calibrate/runner.js';
import { sensitivitySection, traitSection } from '../calibrate/sensitivity.js';

/** The report's commit: HEAD, marked when tracked files differ from it (the run was not of that commit alone). */
export const commitLabel = (head: string, status: string): string => (status.trim() ? `${head} + uncommitted changes` : head);

/** `lab calibrate`: play the run, print PASS/FAIL per check and write the markdown report. */
export async function calibrateCommand(flag: (n: string) => string | undefined, args: string[] = []): Promise<void> {
  const games = Number(flag('games') ?? 2176), weeks = Number(flag('weeks') ?? 17), workers = flag('workers') ? Number(flag('workers')) : undefined;
  const units = planUnits(games, weeks), seed = Number(flag('seed') ?? 1);
  const t0 = Date.now(), r = await runCalibration({ units, seed, workers, tweak: flag('tweak') });
  const rows = gradeRun(r), commit = commitLabel(execSync('git rev-parse --short HEAD').toString().trim(), execSync('git status --porcelain --untracked-files=no').toString());
  for (const x of rows) console.log(`${x.pass ? 'PASS' : 'FAIL'}  ${x.label.padEnd(40)} ${Number.isFinite(x.value) ? x.value.toFixed(2) : '–'}  (${x.band[0]}–${x.band[1]})`);
  console.log(`${rows.filter(x => x.pass).length}/${rows.length} pass · ${r.measures.length} games · ${((Date.now() - t0) / 60000).toFixed(1)} min · p95 ${r.timing.p95.toFixed(2)} s/game`);
  const run = (tweak: string) => runCalibration({ units, seed, workers, tweak }), extras: string[] = [];
  if (args.includes('--sensitivity')) { const x = await sensitivitySection(r, run); extras.push(x.text); for (const y of x.rows) console.log(`${y.pass ? 'PASS' : 'FAIL'}  sensitivity ${y.label}: ${(100 * y.relChange).toFixed(1)}%`); }
  if (args.includes('--traits')) { const x = await traitSection(r, run); extras.push(x.text); for (const y of x.rows) console.log(`${y.pass ? 'PASS' : 'FAIL'}  trait ${y.traitId} (${y.cls}): ${(100 * y.change).toFixed(1)}%`); }
  const extra = extras.join(String.fromCharCode(10, 10));
  const out = flag('out') ?? `docs/calibration/${new Date().toISOString().slice(0, 10)}-${ENGINE_VERSION}.md`;
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, formatReport(r, { title: flag('title') ?? `engine ${ENGINE_VERSION}`, commit, wallSeconds: (Date.now() - t0) / 1000, extra }));
  console.log(`Wrote ${out}`);
}
