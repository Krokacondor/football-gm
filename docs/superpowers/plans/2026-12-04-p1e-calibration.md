# Calibration Implementation Plan (Project 1, Plan E)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make full games produce modern-NFL numbers, both as averages and as spreads, measured over 2,000+ games. This closes project 1's acceptance items 2 (calibration targets and distribution checks pass) and 3 (a game in under 10 seconds), and makes item 4 possible (the owner watches a game and agrees it looks like football).

**Architecture:**
- **Measuring.** `@fgm/sim` gains `calibrate/`. It holds pure functions that turn a `GameRecord` into per-team lines and diagnostics (`measure.ts`), and a locked target table with its NFL sources (`targets.ts`).
- **Running.** `@fgm/lab` gains a parallel runner. Node `worker_threads` each play whole seasons of 32-team leagues and reduce every game to its lines at once, so a frame-heavy record never crosses threads. There is a `lab calibrate` command, a markdown report in `docs/calibration/`, sensitivity and trait harnesses, and an opt-in gate test (`FGM_CAL=1`) that a tuning task turns red, then green.
- **Tuning.** Seven tuning tasks change only the curves they name, in causal order:
  1. protection;
  2. the run game;
  3. the passing game;
  4. penalties;
  5. game flow (fourth downs, clock, drives);
  6. kicking and returns;
  7. home field and the spread of results.
  
  Each knob change is ledgered with its measured effect.

**Tech Stack:** TypeScript monorepo (npm workspaces), Vitest, tsx, Node `worker_threads`. Packages are as they stand on main `84fab7f`.

**Spec:** `docs/superpowers/specs/2026-12-01-people-and-game-sim-design.md`, mainly:
- §13: calibration targets, distributions, sensitivity and trait checks;
- §14: acceptance 2, 3 and 4;
- §10.2: named, separately tuned curves;
- §7.3: trait cap;
- §9: home field.

## Where the engine stands (measured 2026-12-04, main `84fab7f`)

These come from 40 full games (league seed 7) against 2025 NFL regular-season figures from nflverse.

| Measure (per team per game unless noted) | Sim | NFL 2025 |
|---|---|---|
| Points | 25.1 | 23.0 |
| Offensive plays | 73.9 | 60.6 |
| Drives | 15.7 | 10.5 |
| Completion % | 66.4 | 64.3 |
| Yards per attempt | 7.51 | 7.02 |
| Sacks | 7.17 | 2.37 |
| Sacks per dropback | 16.4% | 6.5% |
| Interception % | 0.9 | 2.18 |
| Yards per carry | 3.74 | 4.36 |
| Runs stuffed (≤ 0 yd) | 32.5% | 18.0% |
| Runs of 20+ | 4.6% | 2.3% |
| Passes of 20+ | 8.0% | 8.9% |
| Third-down rate | 23.7% | 39.8% |
| Median 3rd-down distance | 9 | 6 |
| Fourth-down tries | 4.08 (2.16 of them at 7+ yd) | 1.62 (0.25 at 7+) |
| FG % | 90.6 | 85.6 |
| Accepted penalties | 3.7 | 6.4 |
| Home wins | 50% | 53.8% |
| Games decided by 21+ | 32.5% | 18.0% |
| One-score games (≤ 8) | 37.5% | 53.3% |
| Seconds per game (sim time) | 1.57 | n/a |

The QB's average time to throw is 1.9 s and sacks land at about 2.5 s. Two thirds of sacks follow a blocker being shed (`passBlockOutcome` holdTime `2.25 + 0.045·margin`).

Missing or rare foul families:
- defensive holding: 0.03 vs 0.33;
- DPI: 0.14 vs 0.51;
- unnecessary roughness, illegal formation and neutral-zone infraction: not modelled.

Generated teams differ little in strength (largest starter-average gap 5.8 points).

## Owner context

The owner has asked twice that both low- and high-scoring games stay. The distribution gates below keep both tails (totals under 30 and totals of 60+ each have a band), and they come from real NFL frequencies.

## Global Constraints

- **Targets come from a public source (§13 "verify against a public source before locking").** The source is nflverse (`github.com/nflverse/nflverse-data` releases `stats_team`, `stats_player`, `pbp`, and `nfldata/data/games.csv`), 2024 and 2025 regular seasons. The bands in Task 1's table are locked; changing one needs a ledger `Ruling:` that cites a measured NFL figure.
- **§10.2:** every tuned quantity stays a named curve in the file that owns it. Constants used by more than one check move to a named `const` at the top of their module, never into a shared bag of magic numbers.
- **§7.3:** traits never change a call or force a result; at most 8 trait checks per player. The trait check in Task 3 is a gate, not a goal to tune toward zero.
- **§6:** `@fgm/sim` stays pure and deterministic, with no `worker_threads` and no `Date` inside sim. Parallel running lives in `@fgm/lab`.
- **Determinism:** a calibration run's numbers depend only on `(leagueSeeds, weeks, seed)`, never on the worker count.
- **Existing leagues keep their people:** no change to `@fgm/people` generation. The `home.test.ts` snapshot hash stays `5cb7937…`. If Task 10 cannot reach its strength-gap bands from the sim side, that is a stop-and-ask for the owner, not a generation change.
- **Kept working:** every plan A–D2 test, `simulateScrimmage`, `runSeason`, the viewer, and the lab commands.
  - Seed-specific tests that break because draws moved: search seeds instead (standing practice), and ledger each one.
  - A test whose *meaning* conflicts with a calibrated value gets a ledger ruling.
- **NFL rules:** new fouls follow the NFL rulebook. Before coding a foul, confirm its enforcement in the rulebook text and ledger the article.
- **Versions:** `ENGINE_VERSION` becomes `'e'` in Task 11. Recording `format` stays `2`.
- **Speed (§14.3):** p95 sim time per game under 10 s on this PC, measured single-threaded by the runner and reported.
- **Process:**
  - long synchronous loops in tests yield (testkit `sims`);
  - close any Playwright browser before full suite runs;
  - never edit tracked files while the suite runs;
  - calibration runs write logs to the plan workspace and print only a summary.

## Tuning protocol (every task from 4 to 10)

1. **RED.** Add the task's gate assertions to `packages/lab/src/calibrate/gate.test.ts` under `describe('<area>')`. Run `FGM_CAL=1 FGM_CAL_GAMES=544 npx vitest run packages/lab/src/calibrate/gate.test.ts -t '<area>'` (544 games = two 32-team seasons, about 2 min on 12 workers). Expected: FAIL on the task's measures.
2. **Diagnose** with the task's listed diagnostics; the report prints them all.
3. **Change only the knobs the task names, one at a time.** For each: re-run, then add a ledger line `Task N: knob <file:name> <old> → <new>: <measure> <before> → <after>`.
   - A knob not on the list needs a `Ruling:` first.
   - Never fit by special-casing an output (for example, capping sacks per game). Change the cause.
4. **GREEN.** The area's gate passes at 544 games. Then run the whole gate (all areas finished so far) at 1,088 games: earlier areas must still pass.
5. Also tighten the fast play-level guard `packages/sim/src/bands.test.ts` for the area. Write the new bound first and watch it fail against the old engine if the area moved the number. These guards run in `npm test`.
6. Run `npm test` (green), then commit.

---

### Task 1: Calibration measures and the locked targets

**Files:**
- Create: `packages/sim/src/calibrate/measure.ts`, `packages/sim/src/calibrate/targets.ts`, `packages/sim/src/calibrate/measure.test.ts`
- Modify: `packages/sim/src/index.ts` (export both)

**Interfaces:**
- Produces:
  - `interface TeamGameLine { side: Side; teamId: string; opponentId: string; home: boolean; points: number; opponentPoints: number; plays: number; drives: number; dropbacks: number; attempts: number; completions: number; passYards: number; sacks: number; interceptions: number; scrambles: number; throwaways: number; carries: number; rushYards: number; stuffs: number; runs20: number; passes20: number; fumblesLost: number; thirdDowns: number; thirdConverted: number; thirdDistances: number[]; fourthTries: number; fourthByDistance: Record<'1' | '2-3' | '4-6' | '7+', number>; fga: number; fgm: number; fgByBand: Record<'<30' | '30-39' | '40-49' | '50+', { att: number; made: number }>; penalties: number; penaltiesByFoul: Record<string, number>; timeToThrowSum: number; throws: number; sackTimeSum: number; targetsByPosition: Record<string, number>; kickReturns: number; kickReturnFumblesLost: number; punts: number; puntNetSum: number }`
  - `interface PlayerSeasonLine { playerId: string; teamId: string; position: Position; passYards: number; passTds: number; rushYards: number; rushTds: number; receptions: number; recYards: number; recTds: number; sacks: number; interceptions: number }`
  - `interface GameMeasure { lines: [TeamGameLine, TeamGameLine]; overtime: boolean; weather: { roof: 'dome' | 'open'; snow: boolean; windMph: number }; players: PlayerSeasonLine[] }`
  - `measureGame(g: GameRecord, rosters: ReadonlyMap<string, Position>): GameMeasure`
  - `interface CalibrationSummary { games: number; perTeam: Record<TargetId, number>; diagnostics: Record<string, number | Record<string, number>>; distributions: Record<DistributionId, number> }`
  - `summarize(ms: GameMeasure[]): CalibrationSummary`
  - `TARGETS: readonly Target[]`, where `Target = { id: TargetId; label: string; band: [number, number]; nfl: { y2024?: number; y2025: number }; definition: string }`
  - `DISTRIBUTIONS: readonly Target[]` with `id: DistributionId`
  - `grade(s: CalibrationSummary): { id: string; label: string; value: number; band: [number, number]; pass: boolean }[]`

**Definitions, matching nflverse so the numbers compare:**
- **Offensive play:** a scrimmage `play` record with actors (pass, run, sack or scramble). Kneels and spikes (their own phases) are excluded, and so are no-play penalties.
- **Dropback:** the events contain `throw`, `throwaway` or `sack`, or a `scramble`.
- **Attempt:** `throw` or `throwaway`. Sacks and scrambles are not attempts.
- **Carry:** a non-dropback run plus a scramble (nflverse counts scrambles as rushes).
- **Gross YPA:** completion yards ÷ attempts.
- **Passes of 20+:** completions of 20+ yards ÷ attempts.
- **Third-down conversion:** the snap ends at or past the marker, scores a touchdown, or draws an accepted defensive foul giving a first down.
- **Fourth-down try:** a scrimmage play on 4th down.
- **Fumbles lost:** the team's turnovers minus its interceptions thrown.
- **FG attempt:** a `fieldGoal`-phase special record; it is made if `score.kind === 'fieldGoal'`. FG distance = `100 − losX + 17`.
- **Accepted penalties:** each accepted flag counts against its side.
- **Time to throw:** first `throw` or `throwaway` event time; sack time = the `sack` event time.
- **Target position:** the receiver's roster position (via `rosters`).
- **Season player lines:** accumulated from the box (`passing`, `rushing`, `receiving`) plus sack and interception events credited to the defender.

**Locked targets.** `targets.ts` carries the NFL 2024 and 2025 values as data.

| id | Measure | NFL 2024 / 2025 | Band | Note |
|---|---|---|---|---|
| points | Points | 22.9 / 23.0 | 20–25 | spec |
| plays | Offensive plays | – / 60.6 | 57–64 | spec said 60–67. Ruling: the verified mean sits at that band's floor |
| compPct | Completion % | 65.3 / 64.3 | 62–67 | spec |
| ypa | Gross yards per attempt | 7.13 / 7.02 | 6.6–7.4 | spec |
| sacks | Sacks | 2.42 / 2.37 | 2.0–2.8 | spec |
| intPct | Interception % | 2.17 / 2.18 | 1.9–2.7 | spec |
| ypc | Yards per carry | 4.44 / 4.36 | 4.1–4.7 | spec |
| runs20 | Runs of 20+, % of carries | 2.5 / 2.3 | 1.8–3.2 | spec said 2–4. Ruling: the verified rate sits at its floor |
| passes20 | Completions of 20+, % of attempts | 8.9 / 8.9 | 7–10 | spec |
| fumblesLost | Fumbles lost | 0.50 / 0.46 | 0.3–0.7 | spec |
| thirdDown | Third-down rate % | – / 39.8 | 36–42 | spec |
| fourthTries | Fourth-down tries | – / 1.62 | 1.1–1.9 | spec |
| fgPct | FG % | 84.0 / 85.6 | 82–89 | spec |
| fga | FG attempts | 2.05 / 2.00 | 1.6–2.4 | new |
| penalties | Accepted penalties | 6.44 / 6.37 | 5–7 | spec |
| homeWin | Home win % (decided games) | 52.4 / 53.8 | 52–57 | spec |

| id (distributions) | Measure | NFL 2024 / 2025 | Band |
|---|---|---|---|
| totalMedian | Combined points, median | 45.5 / 45 | 41–50 |
| totalsUnder30 | Games under 30 combined | 9.2% / 11.4% | 6–16% |
| totals60 | Games of 60+ combined | 13.2% / 16.5% | 9–22% |
| marginMedian | Winning margin, median | 7 / 8 | 6–10 |
| blowouts | Margin of 21+ | 18.4% / 18.0% | 12–25% |
| oneScore | Margin of 8 or less | 55.9% / 53.3% | 46–62% |
| overtime | Games to OT | 5.5% (both years) | 3–9% |
| sackPerDropback | Sacks ÷ dropbacks | – / 6.5% | 5.5–8% |
| scramblePerDropback | Scrambles ÷ dropbacks | – / 5.5% | 4–7.5% |
| stuffRate | Designed runs for ≤ 0 yd | – / 18.0% | 15–22% |
| drives | Drives per team | – / 10.5 | 9.8–11.5 |
| thirdDistance | Median 3rd-down distance | – / 6 | 5–7 |
| fourthLong | 4th-down tries at 7+ yd, per team | – / 0.25 | 0–0.45 |
| shareWR / shareTE / shareRB | Target share by position | 60.1/22.4/17.5 · 57.7/23.9/18.0 | 54–64 / 18–27 / 14–22 |
| fg40 / fg50 | FG % at 40–49 / 50+ | 79/73 · 87/72 | 76–92 / 62–80 |
| krFumble | Kick returns lost by fumble | – / 0.67% | 0–1.5% |

Season leaders: Task 2 reports these per simulated season, as the mean over seasons of the 32-team league's leader.

| Leader | NFL 2024 / 2025 | Band |
|---|---|---|
| Passing yards | 4,918 / 4,707 | 4,300–5,300 |
| Passing TDs | 43 / 46 | 32–50 |
| Rushing yards | 2,005 / 1,621 | 1,450–2,100 |
| Receiving yards | 1,708 / 1,793 | 1,450–1,950 |
| Receptions | 127 / 129 | 110–145 |
| Sacks | 17 / 23 | 14–24 |
| Interceptions | 9 / 7 | 6–11 |

- [ ] **Step 1: Write the failing tests** in `measure.test.ts`, on hand-built minimal `GameRecord`s. The builder lives in the test file and fills only the fields `measureGame` reads.
  - `'a sack is a dropback, not an attempt'`: a record with one sack play and one completed 25-yd throw ⇒ `dropbacks 2, attempts 1, sacks 1, passes20 1`.
  - `'a scramble is a carry and a dropback'` ⇒ `carries 1, dropbacks 1, scrambles 1, attempts 0`.
  - `'kneels and spikes are not plays'` ⇒ `plays` counts only the one real snap.
  - `'third down converts at the marker, by touchdown, or by an accepted defensive foul'`: four 3rd-down snaps (gain = distance, a TD, a defensive holding accepted, a short gain) ⇒ `thirdDowns 4, thirdConverted 3`.
  - `'field goals are banded by distance'`: losX 70 ⇒ a 47-yd kick in `'40-49'`.
  - `'summarize gives per-team means and home win share over decided games'`: two measures (home won one, one tie) ⇒ `perTeam.homeWin === 100`, `distributions.overtime` counts the OT flag.
  - `'grade flags values outside the band'`: `grade` on a summary with `sacks 7.2` ⇒ the `sacks` row has `pass: false`; `points 23` ⇒ `pass: true`.
  - `'every target carries its NFL value inside its band'`: for each of `TARGETS` and `DISTRIBUTIONS`, `nfl.y2025` lies within `band`.
- [ ] **Step 2: Run** `npx vitest run packages/sim/src/calibrate/measure.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `measure.ts` and `targets.ts` as above. Percent values are stored as percents (64.3, not 0.643) so the report reads like the table.
- [ ] **Step 4: Run** the same command. Expected: PASS. Then `npm run typecheck`: clean.
- [ ] **Step 5: Commit** `feat(sim): calibration measures and locked NFL targets`.

### Task 2: Parallel runner, `lab calibrate`, report and gate

**Files:**
- Create: `packages/lab/src/calibrate/runner.ts`, `packages/lab/src/calibrate/worker.ts`, `packages/lab/src/calibrate/report.ts`, `packages/lab/src/commands/calibrate.ts`, `packages/lab/src/calibrate/runner.test.ts`, `packages/lab/src/calibrate/gate.test.ts`
- Modify: `packages/lab/src/cli.ts` (command and usage), root `package.json` (script `"calibrate": "npm run lab -- calibrate"`)
- Create (output): `docs/calibration/2026-12-04-baseline.md`

**Interfaces:**
- Consumes: `measureGame`, `summarize`, `grade`, `TARGETS` and `DISTRIBUTIONS` (Task 1); `runSeason` (`onGame`); `generateLeague(seed, 32)`.
- Produces:
  - `interface CalRun { leagueSeeds: number[]; weeks: number; seed: number; workers: number; tweak?: TweakId }`
  - `runCalibration(r: CalRun): Promise<{ measures: GameMeasure[]; seasons: PlayerSeasonLine[][]; timing: { p50: number; p95: number; max: number } }>`
  - `type TweakId = string`: a named team tweak looked up in `worker.ts`'s registry. Workers cannot receive functions; Task 3 adds entries.
  - `formatReport(sum: CalibrationSummary, graded, leaders, timing, meta): string`
  - `gamesToRun(): number`: from `FGM_CAL_GAMES`, default 2176 (8 seasons × 272).

**Decisions:**
- **One work unit = one season** of one 32-team league (`generateLeague(seed, 32)`, `runSeason({ weeks: 17, preseasonWeeks: 0 })`): 272 games, with game plans, usage, injuries and rotation carried as in a real season. `FGM_CAL_GAMES=N` runs `ceil(N / 272)` seasons, league seeds `1..k`; the last season is cut short at week `ceil(remaining / 16)`. The worker measures each game in `onGame` and drops the record.
- **Worker bootstrap:** `new Worker(new URL('./worker.ts', import.meta.url), { execArgv: ['--import', 'tsx'], workerData })`. The pool size is `min(workers, units)`, with `workers` defaulting to `max(1, os.cpus().length − 4)`. Results are collected in unit order, which keeps the run deterministic regardless of worker count.
- **Timing:** each worker times `simulateGame` calls with `performance.now()` inside its `onGame` bracket; that lives in lab, not sim. The pool reports p50, p95 and max.
- **Report:**
  - a header (engine version, main commit, games, league seeds, wall time);
  - the targets table (value, band, NFL, PASS/FAIL);
  - the distributions table;
  - the leaders table;
  - a strength-gap table, with terciles of the absolute pregame starter-average gap and the better side's win %;
  - conditions splits: dome, open fair, rain, snow, wind ≥ 15 (points, YPA and FG% each);
  - penalties by foul against the NFL per-team table in `targets.ts`;
  - timing.
- **CLI:** `npm run calibrate -- [--games 2176] [--workers N] [--out path] [--tweak id]` prints the PASS/FAIL table and writes the report (default `docs/calibration/<date>-<engine>.md`).
- **Gate:** `gate.test.ts` uses `describe.runIf(process.env.FGM_CAL)`. One shared run is computed in `beforeAll`, and one `describe` per area asserts that area's ids pass (`grade(...).filter(id in area).every(pass)`), printing failing rows in the message. Areas and their ids:

  | Area | Ids |
  |---|---|
  | protection | sacks, sackPerDropback, scramblePerDropback |
  | run | ypc, stuffRate, runs20, fumblesLost |
  | pass | compPct, ypa, intPct, passes20, shareWR, shareTE, shareRB |
  | penalties | penalties |
  | flow | plays, drives, thirdDown, thirdDistance, fourthTries, fourthLong, points |
  | kicking | fgPct, fga, fg40, fg50, krFumble |
  | spread | homeWin, totalMedian, totalsUnder30, totals60, marginMedian, blowouts, oneScore, overtime, and the strength-gap and leader bands |

  In `npm test` it is skipped.

- [ ] **Step 1: Write the failing tests** in `runner.test.ts`, which runs in the normal suite (small).
  - `'the same run gives the same numbers on 1 or 3 workers'`: `runCalibration({ leagueSeeds: [1], weeks: 1, seed: 1, workers: 1 })` and the same with `workers: 3` give deep-equal `summarize(measures)`.
  - `'a unit is a season: 16 games a week for 32 teams'`: weeks 1 ⇒ `measures.length === 16`.
  - `'timing is reported'`: `timing.p95 > 0`.
  - `'the report lists every target with PASS or FAIL'`: `formatReport(...)` contains each `TARGETS` label and `/PASS|FAIL/`.
- [ ] **Step 2: Run** `npx vitest run packages/lab/src/calibrate/runner.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** the runner, worker, report, command and gate as decided.
- [ ] **Step 4: Run** the test: PASS. Run `npm run typecheck`: clean. Then run `npm run calibrate -- --games 2176 > <workspace>/baseline.log` and write `docs/calibration/2026-12-04-baseline.md`.
  - Expected: it completes and prints the table, which fails sacks, intPct, thirdDown, fourthTries, plays, penalties and homeWin roughly as in "Where the engine stands".
  - Ledger the wall time and p95. If wall time exceeds 20 min, rule on the default `--games` for the gate before continuing.
- [ ] **Step 5: Commit** `feat(lab): parallel calibration runner, report and opt-in gate; baseline report`.

### Task 3: Sensitivity and trait harnesses

**Files:**
- Create: `packages/lab/src/calibrate/sensitivity.ts`, `packages/lab/src/calibrate/traits.ts`, `packages/lab/src/calibrate/sensitivity.test.ts`
- Modify: `packages/lab/src/calibrate/worker.ts` (tweak registry), `packages/lab/src/commands/calibrate.ts` (`--sensitivity`, `--traits`), `gate.test.ts` (areas `sensitivity` and `traits`)

**Interfaces:**
- Consumes: `runCalibration` with `tweak`.
- Produces:
  - `SENSITIVITY: readonly { id: string; label: string; positions: Position[]; ratings: RatingKey[]; measure: (teamLines: TeamGameLine[]) => number; expect: 'up' | 'down' }[]`
  - `TRAIT_CHECKS: readonly { traitId: string; positions: Position[]; production: (p: PlayerSeasonLine[]) => number }[]`
  - `sensitivityRun(id, games): Promise<{ base: number; boosted: number; se: number }>`
  - `traitRun(traitId, games): Promise<{ base: number; withTrait: number; change: number }>`

**Decisions:**
- **Design:** paired. The tweak applies to the even-indexed teams of each league (16 of 32); the same seeds run with and without it. The measure compares the tweaked teams' lines between the two runs.
  - Standard error: from per-team-game values of the paired difference.
  - +10 is applied to the listed ratings of every player at the listed positions, capped at 99.
- **Sensitivity checks** (a pass means the right direction by at least 2 SE, and a relative change of no more than 50%):
  - OL passBlockPower + passBlockFinesse → sacks allowed: down
  - EDGE + IDL powerRush + finesseRush → sacks made: up
  - QB short/medium/deep accuracy → completion %: up
  - OL + TE + FB runBlock → yards per carry: up
  - RB vision + elusiveness + balance → yards per carry: up
  - CB + S manCoverage + zoneCoverage → opponent YPA: down
  - WR + TE hands + contestedCatch → completion %: up
  - LB + S + CB tackling → opponent YPC: down
  - K kickPower + kickAccuracy → FG %: up
- **Trait checks** (§13: no single trait moves a starter's season production by more than about 10%; return specialists excepted). For each positive trait in `TRAITS` with on-field mods, except `punt_returner` and `kick_returner`, the tweak gives the trait to every starter at an eligible position on the tweaked teams. Production by position:
  - QB: passing yards
  - RB: rushing yards
  - WR/TE: receiving yards
  - EDGE/IDL/LB: sacks
  - CB/S: interceptions + passes defended, approximated by interceptions
  - K: FG %
  
  A pass means |change| ≤ 10%, judged on the mean over the eligible starters. Situational traits (weather, red zone, fourth quarter) are measured over the normal mix of games, which is how a season reads.
- Neither harness tunes anything. Task 11 gates both. A failing check found here is ledgered as an input to the tuning tasks.

- [ ] **Step 1: Write the failing tests** in `sensitivity.test.ts` (normal suite, tiny).
  - `'a tweak touches only the even-indexed teams and only the listed ratings'`: apply the `ol-passblock` tweak to `generateLeague(1, 32)`; odd teams deep-equal the original; one even-team OT's `passBlockPower` rose by `min(10, 99 − old)` and its `speed` didn't.
  - `'trait tweak adds the trait to eligible starters only, never past the cap'`.
  - `'sensitivityRun reports base, boosted and se'` on `weeks: 1` (16 games): finite numbers.
- [ ] **Step 2: Run**. Expected: FAIL.
- [ ] **Step 3: Implement.** Then run `npm run calibrate -- --sensitivity --traits --games 1088`, append the results to the baseline report, and ledger the failures.
- [ ] **Step 4: Run** the tests: PASS. Typecheck clean.
- [ ] **Step 5: Commit** `feat(lab): sensitivity and trait calibration harnesses`.

### Task 4: Pass protection and the pocket

**Gate area:** `protection` (sacks 2.0–2.8; sack/dropback 5.5–8%; scrambles 4–7.5%).

**Diagnostics:**
- time to throw (NFL mean is about 2.8 s; target 2.5–3.0 s);
- sack time;
- sacks after a shed vs unblocked;
- `pressureFeel` rate;
- throwaway rate (NFL about 3% of dropbacks; target 2–4%);
- blitz pickup misses (`presnap.protectionMiss`).

**Knobs (and only these):**
- `brains/blocking.ts`:
  - `passBlockOutcome` holdTime: base 2.25, margin slope 0.045, help +1.1, clamp [1.05, 7];
  - the `opposed` noise 10 for pass blocking only (make it a named `PASS_BLOCK_NOISE`).
- `brains/qb.ts`:
  - the first-read times (0.95, 1.5, 1.0, 1.55);
  - `pressureFeel` p (0.35 + 0.006·pocketPresence);
  - the throwaway rule (`w.t > 5.2`, `heat < 2.2 && lap >= 1`). The NFL QB throws it away under pressure well before 5 s: add a pressured-and-covered throwaway when `heat < 2.0` and the current read is covered, chance rising with awareness. Ledger the curve.
- `tryLane` need (1.75 − 0.03·(speed − 70)), for scrambles.

- [ ] **Step 1: RED.** Add `describe('protection')` to the gate, and a play-level guard to `bands.test.ts`: `'sacks 5–9% of dropbacks; throwaways 1.5–5%'` (two seeds, as the file already does). Run both. Expected: FAIL (16% sacks, 0.3% throwaways).
- [ ] **Step 2: Tune** by the protocol.
- [ ] **Step 3: GREEN.** The `protection` gate passes at 544 games, then the full gate so far at 1,088. `bands.test.ts` passes. The existing `'ratings matter: a +12 offensive line…'` test still passes.
- [ ] **Step 4:** `npm test` green. **Commit** `tune(sim): pass protection and pocket — sacks to NFL rates`.

### Task 5: The run game

**Gate area:** `run` (YPC 4.1–4.7; stuffs 15–22%; runs of 20+ 1.8–3.2%; fumbles lost 0.3–0.7).

**Diagnostics:**
- yards-before-contact proxy (carrier x at first `tackle`/contact check minus LOS);
- broken-tackle rate;
- the `runBlock` margin distribution;
- `shed` time on runs;
- pursuit closing on long runs. Plan C noted that equal-speed pursuers can't close; measure the closing speed of the nearest pursuer for runs reaching 15 yd.

**Knobs:**
- `runBlockOutcome` (`drive` 1.3 + 0.03·margin, `shedAfter` 1.5 + 0.03·margin, noise);
- `brains/carrier.ts` cutback and vision constants;
- `contact.ts` tackle/miss/break curve and the fumble chance;
- the pursuit angle lead in the defenders' pursue brain: aim at the carrier's projected point, with the lead from the carrier's velocity.

- [ ] **Step 1: RED.** Gate `describe('run')`; `bands.test.ts`: `'rushing 3.9–4.9 yd/carry, stuffed 14–24%, 20+ runs under 4%'`. Expected: FAIL (stuffs 32%).
- [ ] **Step 2: Tune.**
- [ ] **Step 3: GREEN** as in the protocol. The full gate so far still passes, including `protection`.
- [ ] **Step 4:** `npm test` green. **Commit** `tune(sim): run game — stuffs, YPC and long runs`.

### Task 6: The passing game

**Gate area:** `pass` (completion 62–67; YPA 6.6–7.4; INT 1.9–2.7%; 20+ 7–10%; target shares).

**Diagnostics:**
- interceptions per contested throw;
- the perceived-minus-actual openness at the throw;
- throw-accuracy outcome mix (on the money / catchable / off);
- drop rate;
- the depth-of-target distribution (NFL aDOT about 7.5–8.5 yd);
- target share by position and by slot.

**Knobs:**
- `perceivedOpen` noise (2.1·(1 − fieldVision/110)·mul) and the throw threshold `need` (1.2 + 0.09 per yd past 8; −0.3 per lap; −0.7 felt; −0.4 heat);
- `throwScatter` in `ball.ts`;
- the interception contest in `ball.ts` (defender within reach at arrival, with chance by ballSkills vs contestedCatch);
- catch/drop by hands.

**Review Focus test here:** `'a backup quarterback still runs an offense'`. A 544-game paired run with every QB1 on the tweaked teams unavailable (tweak `qb1-out`) must show completion % lower by 2–10 points and points ≥ 13 per team.

- [ ] **Step 1: RED.** Gate `describe('pass')` and the backup-QB check; `bands.test.ts`: `'completion 60–69%, 6.3–7.7 yd/att, interceptions 1.5–3.2%'`. Expected: FAIL (INT 0.9%).
- [ ] **Step 2: Tune.**
- [ ] **Step 3: GREEN**, then the full gate so far.
- [ ] **Step 4:** `npm test` green. **Commit** `tune(sim): passing game — interceptions, completion and depth`.

### Task 7: Penalties

**Gate area:** `penalties` (5–7 accepted per team), with this per-foul table in the report (NFL 2025 per team, all flags):

| Foul | NFL per team |
|---|---|
| Offensive holding | 1.24 |
| False start | 1.21 |
| DPI | 0.51 |
| Defensive holding | 0.33 |
| Delay of game | 0.32 |
| Unnecessary roughness | 0.32 |
| Offside | 0.26 |
| Illegal formation | 0.20 |
| Illegal contact | 0.17 |
| Face mask | 0.17 |
| Roughing the passer | 0.17 |
| Neutral zone | 0.14 |

Each modelled foul's accepted rate is to land within ±50% of its row, scaled by the acceptance share the sim measures.

**Knobs and additions:**
- `game/penalties.ts` base rates of the existing fouls (`holdingD` 0.03→, `dpi`, `illegalContact`, `roughing`);
- new `Foul` values:
  - `'unnecessaryRoughness'`: 15 yards, an automatic first down when by the defense, dead-ball or live;
  - `'illegalFormation'`: offense, pre-snap, 5 yards;
  - `'neutralZone'`: defense, pre-snap, 5 yards, a dead-ball foul.
  
  Confirm each in the rulebook (Rule 12-2 personal fouls; Rule 7-5 formation; Rule 7-4 neutral zone), ledger the article, and follow the existing enforcement paths (`chooseAcceptance`, pre-snap flags as `falseStart`/`offside` do). The viewer's foul names map gains the three labels.

- [ ] **Step 1: RED.**
  - Unit tests in `penalties.test.ts`:
    - `'unnecessary roughness by the defense: 15 yards and a first down'`;
    - `'illegal formation is a 5-yard pre-snap foul on the offense'`;
    - `'neutral zone infraction is a 5-yard dead-ball foul on the defense'`.
  - Gate `describe('penalties')`.
  - Expected: FAIL.
- [ ] **Step 2: Implement** the three fouls (tests pass), then tune the rates.
- [ ] **Step 3: GREEN** (gate at 544, full gate so far at 1,088).
- [ ] **Step 4:** `npm test` green. **Commit** `feat(sim): unnecessary roughness, illegal formation, neutral zone; tune penalty rates`.

### Task 8: Game flow — fourth downs, clock and drives

**Gate area:** `flow` (plays 57–64; drives 9.8–11.5; third down 36–42%; median 3rd-down distance 5–7; fourth-down tries 1.1–1.9 with 7+ yd ≤ 0.45; points 20–25).

**Diagnostics:**
- seconds of game clock per snap, including the between-snap runoff (NFL: about 3,600 ÷ 60.6 per team-snap pair ≈ 29.7 s per snap);
- fourth-down choice by distance and field zone, against the NFL table (per team: 1 yd 0.66, 2–3 yd 0.41, 4–6 yd 0.29, 7+ yd 0.25);
- `convertChance` against the measured conversion by distance;
- tempo mix (huddle, hurry, milk).

**Knobs:**
- `game/decide.ts`:
  - `convertChance(distance, offenseRating)`: refit it to the sim's own measured conversion by distance after Tasks 4–6, so the coach's estimate matches outcome, as `fgChance` does;
  - `PUNT_NET` (NFL net about 41–43);
  - the go/punt `lean` and noise;
- `game/pace.ts` and `game/game.ts` between-snap runoff: the huddle play-clock usage, the snap-time distribution within the 40-s clock, and milk/hurry tempos.

**Review Focus test here:** `'a team trailing late throws and hurries'`. Over the 544-game gate, on snaps in the last 2:00 of Q4 by a team trailing by 1–16: pass share ≥ 75% and hurry tempo ≥ 70%.

- [ ] **Step 1: RED.** Gate `describe('flow')` and the late-game check. Unit test in `decide.test.ts`: `'convertChance matches measured conversion within 6 points at 1, 3, 6 and 10 yards'`, against a fixture table recorded in the test from the Task 8 diagnostic run, with ledger provenance. Expected: FAIL.
- [ ] **Step 2: Tune.**
- [ ] **Step 3: GREEN** at 544, then the full gate so far at 1,088.
- [ ] **Step 4:** `npm test` green. **Commit** `tune(sim): fourth downs, pace and drives`.

### Task 9: Kicking and returns

**Gate area:** `kicking` (FG 82–89%; FGA 1.6–2.4; 40–49 at 76–92%; 50+ at 62–80%; kick-return fumbles lost ≤ 1.5%).

**Diagnostics:**
- FG % by distance band against NFL 2025 (<30 98%, 30–39 95%, 40–49 87%, 50–59 72%, 60+ 57%);
- PAT % (NFL 95.9%);
- net punt (NFL about 41–43);
- kick-return average (NFL 25.9–27.6) and punt-return average (about 10);
- touchback share.

**Knobs:** `special/kick.ts` range and accuracy sigma (keeping `fgChance` = `kickCheck`, which the existing 4-point test enforces), PAT distance handling, return ball security in `special/play.ts`, and return-lane constants.

- [ ] **Step 1: RED.** Gate `describe('kicking')`; `kick.test.ts`: `'an average kicker makes 68–80% from 50'` (plan C measured about 90%). Expected: FAIL.
- [ ] **Step 2: Tune.**
- [ ] **Step 3: GREEN**, then the full gate so far.
- [ ] **Step 4:** `npm test` green. **Commit** `tune(sim): kicking range, accuracy and return security`.

### Task 10: Home field and the spread of results

**Gate area:** `spread`:
- home win 52–57%;
- totals median 41–50; under 30 at 6–16%; 60+ at 9–22%;
- margin median 6–10; 21+ at 12–25%; one-score at 46–62%;
- OT at 3–9%; ties ≤ 1%;
- strength terciles: the better team wins more as the gap grows; the top tercile 68–88%; the lowest tercile 50–62%; upsets in the top tercile ≥ 12%;
- season-leader bands (Task 1).

**Diagnostics:**
- home vs road splits (penalties, turnovers, points);
- the crowd effect size;
- per-drive scoring variance;
- the turnover margin vs result;
- the weather splits.

**Knobs:**
- the home composure and communication effect (`ratings.ts` condition modifier for home/road, and `crowd.ts` scale);
- the strength sensitivity of contests is already settled by Tasks 4–9. If the terciles fail, first check the sensitivity harness numbers. If ratings already move their areas sensibly and the gap still decides too little, **stop and ask the owner** whether generated leagues should spread team strength wider. That would change existing leagues; see Global Constraints.

**Review Focus tests here:**
- `'bad weather lowers scoring without breaking it'`: snow or wind ≥ 20 open-air games score 70–97% of dome points, and FG % falls;
- `'mismatched teams: the better team usually wins, upsets still happen'` (the top tercile bands above);
- `'overtime is rare and ties are rarer'`.

- [ ] **Step 1: RED.** Gate `describe('spread')` with the review-focus checks. Expected: FAIL (home 50%, blowouts 32%).
- [ ] **Step 2: Tune.**
- [ ] **Step 3: GREEN** at 1,088 (spread needs the larger sample), then the full gate.
- [ ] **Step 4:** `npm test` green. **Commit** `tune(sim): home field and the spread of results`.

### Task 11: Acceptance run, guards, version and the owner's game

**Files:**
- Modify: `packages/sim/src/constants.ts` (`ENGINE_VERSION = 'e'`), `packages/sim/src/bands.test.ts` (final guards at the calibrated levels, with ±25% of each band's width as slack for the smaller sample), `packages/viewer/index.html` tag "plan E"
- Create: `docs/calibration/<date>-e.md` (the acceptance report)

- [ ] **Step 1:** Add `describe('sensitivity')` and `describe('traits')` gate assertions (every sensitivity check passes; every trait check is within 10%). Run them at 1,088 games. Expected: pass. A failure is tuned under the protocol here, ledgered against the curve it touches.
- [ ] **Step 2: Acceptance run.** `FGM_CAL=1 FGM_CAL_GAMES=2176 npx vitest run packages/lab/src/calibrate/gate.test.ts`. Expected: every area passes. Then `npm run calibrate -- --games 2176 --sensitivity --traits`, which writes the acceptance report. Timing p95 < 10 s (§14.3).
- [ ] **Step 3:** Set `ENGINE_VERSION = 'e'`, update the tag, and run `npm test` and `npm run typecheck`: green and clean.
- [ ] **Step 4: Demo for the owner** (§14.4). Run `npm run lab -- game --league-seed 7 --home STL --away DET --seed 1`, then a snow game and a dome game. Open the viewer, take screenshots to the plan workspace `demo/`, and list the box scores beside the NFL averages in the final message.
- [ ] **Step 5: Commit** `chore: engine e — calibrated; acceptance report`.

## Review Focus

1. **Backup quarterback starts** (QB1 hurt): the offense gets worse but still functions. Task 6, `qb1-out`.
2. **Late-game trailing offense**: it throws, hurries and uses timeouts, and never milks the clock. Task 8.
3. **Bad weather** (snow, wind of 20+ mph) lowers scoring and kicking without producing absurd games. Task 10.
4. **Mismatched teams**: the stronger team usually wins, but upsets still happen in the largest gaps. Task 10.
5. **Overtime and ties** are rare, as in the NFL (5.5% OT, about 0.2% ties). Task 10.
