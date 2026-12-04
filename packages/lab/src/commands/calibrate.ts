import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { ENGINE_VERSION } from '@fgm/sim';
import { formatReport, gradeRun } from '../calibrate/report.js';
import { planUnits, runCalibration } from '../calibrate/runner.js';

/** `lab calibrate`: play the run, print PASS/FAIL per check and write the markdown report. */
export async function calibrateCommand(flag: (n: string) => string | undefined, extraSections: (games: number) => Promise<string> = async () => ''): Promise<void> {
  const games = Number(flag('games') ?? 2176), weeks = Number(flag('weeks') ?? 17), workers = flag('workers') ? Number(flag('workers')) : undefined;
  const t0 = Date.now(), r = await runCalibration({ units: planUnits(games, weeks), seed: Number(flag('seed') ?? 1), workers, tweak: flag('tweak') });
  const rows = gradeRun(r), commit = execSync('git rev-parse --short HEAD').toString().trim();
  for (const x of rows) console.log(`${x.pass ? 'PASS' : 'FAIL'}  ${x.label.padEnd(40)} ${Number.isFinite(x.value) ? x.value.toFixed(2) : '–'}  (${x.band[0]}–${x.band[1]})`);
  console.log(`${rows.filter(x => x.pass).length}/${rows.length} pass · ${r.measures.length} games · ${((Date.now() - t0) / 60000).toFixed(1)} min · p95 ${r.timing.p95.toFixed(2)} s/game`);
  const extra = await extraSections(games);
  const out = flag('out') ?? `docs/calibration/${new Date().toISOString().slice(0, 10)}-${ENGINE_VERSION}.md`;
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, formatReport(r, { title: flag('title') ?? `engine ${ENGINE_VERSION}`, commit, wallSeconds: (Date.now() - t0) / 1000, extra }));
  console.log(`Wrote ${out}`);
}
