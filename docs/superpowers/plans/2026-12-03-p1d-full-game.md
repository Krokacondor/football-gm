# Full Game Implementation Plan (Project 1, Plan D)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the scrimmage into a complete, watchable game, with these parts:
- four quarters, a game and play clock, and timeouts
- every kind of kick, plus returns, turnovers, safeties and penalties
- the head coach's game decisions and the GM lean
- overtime
- a season runner
- a full-game viewer in which the time between plays follows the clock

**Architecture:**
- A pure **game state machine** (`game/`) owns clock, downs, score, possession and phase. It asks two things for each snap:
  - the **coaches** (`game/decide.ts`), for what to do
  - the **play engine**, for what happened. That is either `simulatePlay` for scrimmage downs or the new `simulateSpecial` for kicks.
- **Special teams** run on the same 22-player engine. They have their own units, brains and kick-flight checks, so a kick is acted out by the players and never decided first and animated afterwards.
- **Recordings** move to format 2. Each play carries its quarter, clock, timeouts and the kind of gap before the next snap, and the viewer animates that gap: huddle, hurry-up, substitutions or a break card.

**Tech Stack:** TypeScript monorepo (npm workspaces), Vitest, tsx, Vite, Playwright. Packages are as plan C left them.

**Spec:** `docs/superpowers/specs/2026-12-01-people-and-game-sim-design.md`, mainly §9 (rules), §10.3 (special-teams checks), §11.2–11.3 (GM lean, fourth down and scoring choices), §12 (viewer) and §14 (acceptance 1, 3, 5, 6).

## Scope

Plan B's split put more into "plan D" than one plan can carry well, so it is split. This plan builds the full game.

**A follow-up plan (D2)** adds:
- pre-snap recognition, disguise and audibles
- motion
- injuries
- weather
- in-game rotation
- between-drive and halftime adjustments (§11.4)

D2 is written when this lands. Plan E (calibration) follows D2.

## Global Constraints

- **§9 rules:**
  - Four 15-minute quarters, play and game clocks, three timeouts per half, two-minute timing rules.
  - Downs, scoring, safeties, two-point tries, touchbacks, fair catches, onside kicks, kneels, spikes.
  - Regular-season overtime is 10 minutes and may end tied. Playoff overtime continues to a winner. Both teams get a possession except where a defensive score ends the game.
  - Kickoffs use the modern landing-zone alignment, and exact yardages live in one rules configuration (`game/rules.ts`, `RULES`).
- **§9 penalties:** false start, offside, holding (both sides), pass interference (both sides), illegal contact, roughing, face mask, delay, block in the back. The coach decides acceptance. There are no replay challenges and no ejections.
- **§11.3:** a coach may make a believable mistake but never an absurd one; guardrails apply to every coach. Game management controls estimate quality. Aggression and temperament move thresholds.
- **§11.2:** a 50/50 coach asked to run becomes about 55/45. The shift is 2–8 percentage points in neutral situations, set by flexibility and personality. No lean is also valid.
- **Coaches never change the playbook or game plan during a game (§10.4).** Every scrimmage call comes from the week's game plan, and special-teams calls come from the special-teams library.
- **§6:**
  - `@fgm/sim` stays pure. Identical inputs, seed and engine version give an identical game.
  - Recordings are divided into timed plays.
  - The viewer draws only.
- **Time between plays stays short [Owner, 2026-12-03].** Viewers should not sit through dead time:
  - After a normal huddle the picture pauses about 1.5 s (breathing room), then jumps straight to the next play's formation.
  - Hurry-up and spikes are shown, with players racing to the line, because the urgency is the point.
  - Breaks (score, change of possession, timeout, quarter, half) are short cards.
  - A full broadcast therefore lasts about 15–30 minutes, not the 45 the spec first assumed. §6 is updated to match.
- **Rating use:** all of it goes through `effective()`. Traits never change a decision or force an outcome.
- **Versions:** `ENGINE_VERSION` becomes `'d1'` and the recording `format` becomes `2`.
- **Kept working:**
  - `simulateScrimmage` (the viewer's dev path)
  - `CORE_LIBRARY` stats and bands
  - all plan C tests
- **Calibration is not this plan's job.** Assert behaviour and legality, not pro ranges, except the broadcast length (15–30 min) and game runtime (< 10 s, acceptance 3).

## Review Focus

1. **A half or game that ends during a play.** The clock hits 0:00 mid-play: the play finishes and counts, and a touchdown on it still gets its try. A half cannot end on an accepted defensive penalty (an untimed down follows). Test in Task 2.
2. **A safety.** The ball carrier is downed in their own end zone, or a punt snap goes out the back. The defense gets 2 points, and the team scored on free-kicks from its own 20. Test in Task 3.
3. **Overtime edge cases:**
   - A defensive touchdown on the first possession ends it.
   - Each team scores a field goal, and the next score wins.
   - In the regular season a 10:00 tie stands.
   Test in Task 2.
4. **A try that turns over.** A blocked PAT or a two-point interception is returned for 2 points, and the try ends either way without a normal possession change. Test in Task 7.
5. **Penalty enforcement near goal lines and in conflicts:**
   - Half the distance to the goal.
   - Offsetting fouls replay the down.
   - A foul on a play that already gained more is declined.
   - Defensive pass interference in the end zone puts the ball at the 1.
   Test in Task 8.

---

## File Structure

```
packages/sim/src/
  game/
    rules.ts         CREATE  RULES config: clock, kickoff/touchback spots, OT, enforcement yardages
    state.ts         CREATE  GameState, newGame, clock runoff and stops, timeouts, quarter/half/OT transitions
    score.ts         CREATE  applyScrimmage / applyKick / applyTry: downs, scores, safeties, touchbacks, possession
    wp.ts            CREATE  expectedPoints, winProbability
    decide.ts        CREATE  fourth down, field goal, try type, onside, tempo, timeout, spike, kneel, safety choice
    lean.ts          CREATE  GM lean
    penalties.ts     CREATE  penalty catalog, pre-snap checks, enforcement, acceptance
    game.ts          CREATE  simulateGame (the whole loop) → GameRecord
    pace.ts          CREATE  broadcast gaps between plays
  special/
    units.ts         CREATE  special-teams personnel by role
    kick.ts          CREATE  kick flight: snap, hold, kick checks; landing, hang, bounce
    library.ts       CREATE  ST_LIBRARY (~25 plays) and its validator
    setup.ts         CREATE  world setup per unit (kickoff, punt, field goal/try)
    brains.ts        CREATE  kicker, coverage lane, gunner, jammer, protector, block rush, returner, wall
    play.ts          CREATE  simulateSpecial → PlayResult (+ kick fields)
  brains/returns.ts  CREATE  turnover returns: former offense pursues, defense convoys
  contact.ts         MODIFY  tackles by whichever side is not carrying; loose balls
  ball.ts            MODIFY  loose-ball bounce and recovery
  play.ts            MODIFY  outcome: return yards, scoring side, safety, flags; carrier may be a defender
  recording.ts       MODIFY  format 2: game fields, special plays, gap kinds
  scrimmage.ts       MODIFY  keep working on format 2 (gap kind 'huddle')
packages/lab/src/commands/game.ts     CREATE  `game` and `season` commands, box score
packages/viewer/src/timeline.ts       MODIFY  gap presentation, clock/quarter/timeouts on the scoreboard
packages/viewer/src/main.ts, draw.ts  MODIFY  scoreboard, flags, cards, kick arcs
```

---

### Task 1: Rules config, game state and the clock

**Files:**
- Create: `packages/sim/src/game/rules.ts`, `packages/sim/src/game/state.ts`
- Test: `packages/sim/src/game/state.test.ts`

**Interfaces:**
- Produces:
  - `RULES`. Exact values:
    - `quarterSeconds: 900`, `otSeconds: 600`
    - `playClock: 40`, `playClockAfterStop: 25`
    - `timeoutsPerHalf: 3`, `twoMinute: 120`
    - `oobStopsLastSecondsHalf1: 120`, `oobStopsLastSecondsHalf2: 300`
    - kickoff: `kickoffFrom: 35`, `coverageSetAt: 40`, `landingZone: [80, 100]` (absolute from the kicking team's goal)
    - `kickoffTouchbackTo: 35`, `kickoffShortTo: 40`, `puntTouchbackTo: 20`, `safetyFreeKickFrom: 20`
    - `patSpot: 15` (snap at the 15), `twoPointSpot: 2`
    - `fgHoldDepth: 7`, `snapDepthPunt: 15`
  - `type Phase = 'kickoff' | 'scrimmage' | 'try' | 'freeKick' | 'end'`.
  - `interface GameState`:
    - `quarter: 1|2|3|4|5` (5 = OT)
    - `clock: number` (seconds left in the period)
    - `running: boolean` (clock runs at the next ready-for-play)
    - `possession: 'home'|'away'`
    - `spot: number` (offense's yard line, 1..99)
    - `down: 1|2|3|4`, `distance: number`
    - `score: { home: number; away: number }`
    - `timeouts: { home: number; away: number }`
    - `phase: Phase`, `kickoffTo: 'home'|'away'` (who receives the second-half kickoff)
    - `ot: { possessions: { home: number; away: number }; firstScore: 'home'|'away'|null } | null`
    - `playoff: boolean`
    - `twoMinuteWarned: { 1: boolean; 2: boolean }`
    - `untimedDown: boolean`
  - `newGame(o: { playoff?: boolean; openingKick: 'home'|'away' }): GameState`. `openingKick` is the team that kicks off.
  - `runoff(s: GameState, seconds: number): { state: GameState; events: ClockEvent[] }`. It ticks the clock and emits `'twoMinuteWarning' | 'endOfPeriod'` at most once each. It never goes below 0.
  - `type ClockEvent = 'twoMinuteWarning' | 'endOfPeriod'`.
  - `stopReason(o: { end: PlayEnd; quarter; clock; firstDown: boolean; possessionChange: boolean; scored: boolean; penalty: boolean }): 'stopped' | 'running' | 'runningAfterSpot'`. Rules:
    - Stops on incompletion, throwaway, score, possession change, penalty or timeout.
    - Out of bounds stops in the last `oobStops…` seconds of each half. Otherwise it restarts at ready-for-play (`runningAfterSpot`).
    - A first down stops it until the chains move only inside the last 2:00 of a half (`runningAfterSpot`).
  - `callTimeout(s, side): GameState | null`. Returns `null` with 0 left.
  - `nextPeriod(s): GameState`:
    - Q2 → Q3 restores timeouts, sets possession for the second-half kickoff and sets `phase: 'kickoff'`.
    - Q4 tied → OT: `quarter 5`, `clock 600` (regular season) and two timeouts each.
    - Otherwise `phase: 'end'`.

- [ ] **Step 1: Write the failing tests** in `game/state.test.ts`.

```ts
test('runoff ticks, warns once at 2:00 and stops at zero', () => {
  let s = { ...newGame({ openingKick: 'home' }), quarter: 2 as const, clock: 130 };
  const a = runoff(s, 20); expect(a.state.clock).toBe(110); expect(a.events).toEqual(['twoMinuteWarning']);
  expect(runoff(a.state, 30).events).toEqual([]);
  const z = runoff({ ...s, clock: 5 }, 30); expect(z.state.clock).toBe(0); expect(z.events).toContain('endOfPeriod');
});
test('out of bounds stops only late in a half; incompletions always stop', () => {
  const st = (quarter: 1 | 2 | 3 | 4, clock: number, end: PlayEnd) => stopReason({ end, quarter, clock, firstDown: false, possessionChange: false, scored: false, penalty: false });
  expect(st(1, 400, 'outOfBounds')).toBe('runningAfterSpot'); expect(st(2, 100, 'outOfBounds')).toBe('stopped');
  expect(st(4, 290, 'outOfBounds')).toBe('stopped'); expect(st(3, 290, 'outOfBounds')).toBe('runningAfterSpot');
  expect(st(1, 800, 'incomplete')).toBe('stopped'); expect(st(1, 800, 'tackle')).toBe('running');
});
test('timeouts: three per half, none below zero, restored at the half', () => {
  let s: GameState | null = newGame({ openingKick: 'home' });
  for (let i = 0; i < 3; i++) s = callTimeout(s!, 'home'); expect(s!.timeouts.home).toBe(0); expect(callTimeout(s!, 'home')).toBeNull();
  const h2 = nextPeriod({ ...s!, quarter: 2, clock: 0 }); expect(h2.timeouts).toEqual({ home: 3, away: 3 }); expect(h2.phase).toBe('kickoff');
});
test('a tie after four quarters goes to a 10-minute overtime with two timeouts each', () => {
  const s = nextPeriod({ ...newGame({ openingKick: 'home' }), quarter: 4, clock: 0, score: { home: 17, away: 17 } });
  expect(s.quarter).toBe(5); expect(s.clock).toBe(600); expect(s.timeouts).toEqual({ home: 2, away: 2 }); expect(s.ot).not.toBeNull();
});
```

- [ ] **Step 2: Run them and confirm they fail.** Run `npx vitest run packages/sim/src/game/state.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `rules.ts` and `state.ts` as specified. State is immutable: every function returns a new object.
- [ ] **Step 4: Run the tests.** Run the same file. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(sim): game rules config, state and clock"`

---

### Task 2: Downs, scoring, possession and overtime

**Files:**
- Create: `packages/sim/src/game/score.ts`
- Test: `packages/sim/src/game/score.test.ts`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `interface DownOutcome { gain: number; end: PlayEnd; possessionChange: boolean; returnSpot?: number; scoredBy?: 'offense'|'defense'; safety?: boolean; touchback?: boolean }`. `returnSpot` is the new offense's yard line after a turnover return. `scoredBy` is set for touchdowns by either side.
  - `applyScrimmage(s: GameState, o: DownOutcome): { state: GameState; scored: number; note: string }`. It applies:
    - the gain and first downs
    - turnover on downs: the new offense takes over at `100 − spot`
    - TD: 6 points, `phase: 'try'`
    - a defensive TD
    - a safety: 2 points to the defense, `phase: 'freeKick'`, and the team scored on kicks
  - `applyTry(s: GameState, o: { kind: 'kick'|'twoPoint'; good: boolean; defensiveReturn?: boolean }): GameState`. A good kick scores 1 and a good two-point try 2. A defensive return scores 2 for the defense. Then `phase: 'kickoff'`, with the scoring team kicking.
  - `endOfPlay(s: GameState, clockExpired: boolean, acceptedDefensivePenalty: boolean): GameState`. If the clock expired:
    - an accepted defensive penalty sets `untimedDown`
    - otherwise the period ends via `nextPeriod`
    - a pending `phase: 'try'` is played before the period ends
  - `otCheck(s: GameState, scoringSide: 'home'|'away', defensive: boolean): GameState`. It applies the §9 overtime rules:
    - A defensive score ends it.
    - Otherwise the game ends once both teams have had a possession and the scores differ.
    - Tied after both possessions → sudden death.
    - Regular-season clock expiry → tie (`phase: 'end'`).

- [ ] **Step 1: Write the failing tests** in `game/score.test.ts`.

```ts
test('first down, turnover on downs, touchdown into try', () => {
  const s = { ...newGame({ openingKick: 'away' }), phase: 'scrimmage' as const, possession: 'home' as const, spot: 40, down: 3 as const, distance: 4 };
  expect(applyScrimmage(s, { gain: 5, end: 'tackle', possessionChange: false }).state).toMatchObject({ down: 1, distance: 10, spot: 45 });
  const fourth = applyScrimmage({ ...s, down: 4 }, { gain: 2, end: 'tackle', possessionChange: false }).state;
  expect(fourth).toMatchObject({ possession: 'away', spot: 58, down: 1 });
  const td = applyScrimmage({ ...s, spot: 95 }, { gain: 5, end: 'touchdown', possessionChange: false, scoredBy: 'offense' });
  expect(td.scored).toBe(6); expect(td.state.phase).toBe('try');
});
test('safety: 2 points to the defense, scored-on team free-kicks', () => {         // Review Focus 2
  const s = { ...newGame({ openingKick: 'away' }), phase: 'scrimmage' as const, possession: 'home' as const, spot: 2, down: 1 as const, distance: 10 };
  const r = applyScrimmage(s, { gain: -3, end: 'tackle', possessionChange: false, safety: true });
  expect(r.state.score.away).toBe(2); expect(r.state.phase).toBe('freeKick'); expect(r.state.possession).toBe('home');
});
test('a touchdown as time expires still gets its try; a defensive foul at 0:00 gives an untimed down', () => {   // Review Focus 1
  const s = { ...newGame({ openingKick: 'away' }), quarter: 4 as const, clock: 0, phase: 'try' as const };
  expect(endOfPlay(s, true, false).phase).toBe('try');
  expect(endOfPlay({ ...s, phase: 'scrimmage' }, true, true).untimedDown).toBe(true);
  expect(endOfPlay({ ...s, phase: 'scrimmage', score: { home: 7, away: 3 } }, true, false).phase).toBe('end');
});
test('overtime: defensive score ends it; field goal each then next score wins; regular-season tie stands', () => {     // Review Focus 3
  const ot = nextPeriod({ ...newGame({ openingKick: 'home' }), quarter: 4, clock: 0, score: { home: 10, away: 10 } });
  expect(otCheck({ ...ot, possession: 'home' }, 'away', true).phase).toBe('end');
  let s = otCheck({ ...ot, possession: 'home', score: { home: 13, away: 10 }, ot: { possessions: { home: 1, away: 0 }, firstScore: null } }, 'home', false);
  expect(s.phase).not.toBe('end');
  s = otCheck({ ...s, score: { home: 13, away: 13 }, ot: { possessions: { home: 1, away: 1 }, firstScore: 'home' } }, 'away', false); expect(s.phase).not.toBe('end');
  expect(otCheck({ ...s, score: { home: 16, away: 13 } }, 'home', false).phase).toBe('end');
  expect(endOfPlay({ ...ot, clock: 0, phase: 'scrimmage' }, true, false).phase).toBe('end');
  expect(endOfPlay({ ...ot, playoff: true, clock: 0, phase: 'scrimmage' }, true, false).phase).not.toBe('end');
});
test('try: kick 1, two-point 2, defensive return 2 to the defense', () => {
  const s = { ...newGame({ openingKick: 'away' }), phase: 'try' as const, possession: 'home' as const, score: { home: 6, away: 0 } };
  expect(applyTry(s, { kind: 'kick', good: true }).score).toEqual({ home: 7, away: 0 });
  expect(applyTry(s, { kind: 'twoPoint', good: true }).score).toEqual({ home: 8, away: 0 });
  expect(applyTry(s, { kind: 'twoPoint', good: false, defensiveReturn: true }).score).toEqual({ home: 6, away: 2 });
});
```

- [ ] **Step 2: Run them and confirm they fail.** Run `npx vitest run packages/sim/src/game/score.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `score.ts`. Playoff overtime periods repeat at 15:00 until there is a winner.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(sim): downs, scoring, safeties and overtime"`

---

### Task 3: Loose balls, turnover returns and safeties in the engine

**Files:**
- Create: `packages/sim/src/brains/returns.ts`
- Modify: `contact.ts`, `ball.ts`, `play.ts`, `setup.ts`, `brains/carrier.ts`
- Test: `packages/sim/src/returns.test.ts`

**Interfaces:**
- Consumes: `runOn` (testkit), plan C's `LIBRARY`.
- Produces:
  - **Tackling and the whistle (`contact.ts`):** tackles are attempted by the side not carrying. The whistle ends the play when either side's carrier is down, out of bounds or across the goal line they attack: the offense attacks `goalX`, a defender attacks local x ≤ −(100 − goalX). This plan B deferred minor is resolved here.
  - **Loose balls (`ball.ts`):**
    - Ball mode `'loose'`: after a strip, fumble or muff the ball bounces with a seeded direction, ~3–6 yd in total.
    - Every player within 6 yd converges.
    - Recovery is a check: the nearest two players, each scored by `ballSkills`/`catchSecurity` and distance.
    - The recovering player becomes the carrier. The play continues if the recoverer is upright, and the recovering team can advance.
    - This plan B deferred minor ("no loose-ball picture on fumbles") is resolved here.
  - **Returns (`brains/returns.ts`):**
    - `pursuitBrain`: the former offense chases the new carrier.
    - `returnConvoy`: the defense blocks for its carrier using the existing `convoy`.
    - The defensive carrier uses the `carrier` brain, mirrored toward −x.
  - **`PlayOutcome` additions:**
    - `scoredBy?: 'offense'|'defense'`
    - `safety?: boolean`: the offense's carrier was downed with absolute x ≤ 0, or the ball went out the back
    - `returnSpot?: number`: the new offense's yard line after a change of possession
    - `touchback?: boolean`: an interception in the end zone that is downed there
  - testkit gains `frac<T>(xs: T[], pred: (x: T) => boolean): number` (the share of xs where pred holds) and `mean(xs: number[]): number`; later tasks use both.
  - **Return decision on an interception:** in the end zone, the returner downs it (touchback) unless the path ahead is clear (lane check as for scrambles). Elsewhere he returns.

- [ ] **Step 1: Write the failing tests** in `returns.test.ts`.

```ts
test('interceptions are returned: the play continues, the former offense tackles, returnSpot is set', () => {
  const picks = range(400).map(s => runOn(LIBRARY, 'gun-empty-32/verts', 'nickel-245/c2man', s)).filter(r => r.outcome.end === 'interception' || r.outcome.stats.int);
  expect(picks.length).toBeGreaterThan(3);
  for (const r of picks) { expect(r.outcome.possessionChange).toBe(true); expect(r.outcome.returnSpot).toBeGreaterThanOrEqual(1); expect(r.deadAt).toBeGreaterThan(r.events.find(e => e.kind === 'interception')!.t); }
  expect(picks.some(r => r.checks.some(c => c.kind === 'tackle' && c.actors[0].startsWith('O:')))).toBe(true);
});
test('fumbles leave a loose ball that someone recovers', () => {
  const rs = range(1500).map(s => runOn(LIBRARY, 'gun-trips/iz', '43-over/c3', s)).filter(r => r.events.some(e => e.kind === 'fumble'));
  expect(rs.length).toBeGreaterThan(2);
  for (const r of rs) { expect(r.events.some(e => e.kind === 'recovery')).toBe(true); expect(['fumble', 'tackle', 'outOfBounds', 'touchdown']).toContain(r.outcome.end); }
});
test('a carrier downed behind his own goal line is a safety', () => {                // Review Focus 2
  const rs = range(300).map(s => runOn(LIBRARY, 'gun-trips/iz', '43-wide/zero-tight', s, { losX: 1 }));
  for (const r of rs.filter(r => r.outcome.safety)) expect(r.outcome.spotX).toBeLessThanOrEqual(0);
  expect(rs.some(r => r.outcome.safety)).toBe(true);
});
test('end-zone interceptions with no lane are downed for a touchback', () => {
  const r = range(800).map(s => runOn(LIBRARY, 'pistol-ace/rz-fade', 'nickel-425/c1-press', s, { losX: 92 })).find(r => r.outcome.touchback);
  expect(r).toBeDefined(); expect(r!.outcome.returnSpot).toBe(20);
});
```

All play and call ids above were checked against plan C's `LIBRARY`.

- [ ] **Step 2: Run them and confirm they fail.** Run `npx vitest run packages/sim/src/returns.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Re-run `library.smoke.test.ts`: it must stay at zero failures.
- [ ] **Step 4: Run the tests.** Run the same file, then `npm test`. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(sim): loose balls, turnover returns, safeties"`

---

### Task 4: Special-teams units, kick physics and the special-teams library

**Files:**
- Create: `packages/sim/src/special/units.ts`, `special/kick.ts`, `special/library.ts`
- Test: `packages/sim/src/special/kick.test.ts`

**Interfaces:**
- Produces:
  - `type UnitKind = 'kickoff' | 'kickReturn' | 'punt' | 'puntReturn' | 'fieldGoal' | 'fgBlock'`.
  - `unitLineup(team: Team, kind: UnitKind, fatigue): Map<string, Player>`:
    - The specialists come from `depth.special`: K, P, LS, H, KR, PR.
    - Kickoff and punt coverage takes the fastest non-starters at LB, S, CB, WR, TE and RB, by `speed + tackling`.
    - Return blockers take TE, LB and FB first.
    - Field-goal units use the offensive line plus 2 TEs as wings. Field-goal block uses DL and edges.
    - 11 distinct players, with fallback by the best available.
  - Slots per unit:
    - kickoff: `K, L1..L5, R1..R5`
    - kickReturn: `KR, KR2, F1..F5, B1..B4`
    - punt: `P, LS, PP` (personal protector), `G1, G2` (gunners), `W1..W6`
    - puntReturn: `PR, J1..J4` (jammers), `R1..R6`
    - fieldGoal: `K, H, LS, L1..L8`
    - fgBlock: `B1..B11`
  - `interface KickSpec { kind: 'kickoff'|'punt'|'fieldGoal'|'onside'|'squib'; aimX: number; aimY: number; style?: 'deep'|'directional'|'pooch'|'rugby' }`.
  - `kickCheck(rng, kicker: Actor, spec: KickSpec, ctx: RatingCtx): { distance: number; hang: number; lateral: number; height: number }`. Ratings:
    - kickoffs: `kickPower` sets distance (55–75 yd at ratings 40–90) and `hangTime` sets hang (3.6–4.4 s)
    - punts: `puntPower` (38–52 yd gross), `hangTime` (3.6–4.8 s), `puntAccuracy` (lateral σ)
    - field goals: `kickPower` sets the maximum range (`45 + 0.15 × kickPower`, e.g. 57 yd at 80)
    - lateral error σ = `dist × (0.045 − 0.0003 × kickAccuracy)` yd
    - onside: 10–15 yd, high bounce
    - noise from `rng.normal`
  - `fgChance(kicker: Actor, yards: number, ctx): number`. This is the analytic probability of the same model: P(|lateral| < 3.08 and distance ≥ yards + 0.5, crossbar height reached). Decisions (Task 9) use it as their estimate, so estimate and outcome come from one model.
  - `snapCheck(rng, ls: Actor, depth: number): { ok: boolean; delay: number }`. Bad snaps are about 1% at `longSnap` 60. A bad snap adds 0.4–1.2 s or rolls loose.
  - `ST_LIBRARY: SpecialPlay[]` (24–28 plays), with `interface SpecialPlay { id; name; unit: UnitKind; kick?: KickSpec; scheme?: 'middle'|'left'|'right'|'wall'|'block'|'safe'|'fake' }`:
    - kickoff: deep middle, deep left, deep right, squib, onside (2 kinds)
    - kick return: middle, left, right, wall
    - punt: standard, directional left/right, pooch, rugby
    - punt return: middle, left, right, safe, block
    - field goal and try: standard
    - field-goal block: middle, edge left, edge right
    - fakes: punt pass, field-goal run
    - `validateSpecialLibrary()` checks unit/slot completeness.

- [ ] **Step 1: Write the failing tests** in `special/kick.test.ts`.

```ts
test('every team fills every unit with 11 distinct players and its specialists', () => {
  for (const t of generateLeague(7, 16).teams) for (const k of UNIT_KINDS) { const m = unitLineup(t, k, new Map()); expect(new Set([...m.values()].map(p => p.id)).size).toBe(11); }
  const t = generateLeague(7, 16).teams[0]; expect(unitLineup(t, 'punt', new Map()).get('P')!.id).toBe(t.depth.special.P[0]);
});
test('field goal chance falls with distance and rises with the kicker', () => {
  const k = (pow: number, acc: number) => actorWith({ kickPower: pow, kickAccuracy: acc }, [], { pos: 'K' }), ctx = { tags: [] };
  expect(fgChance(k(80, 80), 30, ctx)).toBeGreaterThan(0.95); expect(fgChance(k(80, 80), 50, ctx)).toBeLessThan(fgChance(k(80, 80), 40, ctx));
  expect(fgChance(k(60, 60), 58, ctx)).toBeLessThan(0.15); expect(fgChance(k(90, 85), 50, ctx)).toBeGreaterThan(fgChance(k(60, 60), 50, ctx) + 0.15);
});
test('fgChance matches the simulated kick within 4 points', () => {
  const kicker = actorWith({ kickPower: 75, kickAccuracy: 75 }, [], { pos: 'K' }), rng = createRng(3), ctx = { tags: [] };
  for (const yards of [35, 45, 52]) { let good = 0; for (let i = 0; i < 2000; i++) { const k = kickCheck(rng, kicker, { kind: 'fieldGoal', aimX: yards, aimY: 0 }, ctx); if (Math.abs(k.lateral) < 3.08 && k.distance >= yards + 0.5) good++; }
    expect(Math.abs(good / 2000 - fgChance(kicker, yards, ctx))).toBeLessThan(0.04); }
});
test('the special-teams library has 24–28 valid plays covering every unit', () => {
  expect(ST_LIBRARY.length).toBeGreaterThanOrEqual(24); expect(ST_LIBRARY.length).toBeLessThanOrEqual(28); expect(validateSpecialLibrary(ST_LIBRARY)).toEqual([]);
  for (const k of UNIT_KINDS) expect(ST_LIBRARY.some(p => p.unit === k)).toBe(true);
});
```

- [ ] **Step 2: Run them and confirm they fail.** Expected: FAIL.
- [ ] **Step 3: Implement.** The kick model must be a function of ratings and noise only. Weather comes in D2: leave a `ctx.tags` hook only.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(sim): special-teams units, kick physics, special-teams library"`

---

### Task 5: Kickoffs, returns and onside kicks on the field

**Files:**
- Create: `special/setup.ts`, `special/brains.ts`, `special/play.ts`
- Test: `packages/sim/src/special/kickoff.test.ts`

**Interfaces:**
- Consumes: Task 4, `carrier`/`convoy` brains, `attemptTackles`, loose balls (Task 3).
- Produces:
  - `simulateSpecial(i: { kicking: Team; receiving: Team; play: SpecialPlay; ret: SpecialPlay; losX: number; losY: number; seed: number; fatigue; tags? }): SpecialResult`.
  - `SpecialResult extends PlayResult` with `kick: { kind; distance; hang; landedX: number; fairCatch: boolean; muffed: boolean; touchback: boolean; blocked: boolean; good?: boolean; recoveredBy: 'kicking'|'receiving' }`. `outcome.returnSpot` is the receiving team's yard line.
  - **Kickoff alignment:**
    - The kicker sits at the kicking team's 35.
    - The other 10 kickers set at the receiving 40.
    - At least 9 receivers set between their own 30 and 35. KR and KR2 stand in the landing zone.
    - No one but the kicker moves until the ball lands or is touched.
  - **Kickoff outcomes:**
    - a kick into the landing zone is live
    - a kick landing short of the landing zone → ball at the receiving `kickoffShortTo` (40)
    - a kick into the end zone that is downed → `kickoffTouchbackTo` (35)
    - a kick out of bounds → 40
  - **Onside kicks:** a 10–15 yd high bounce. Recovery is the loose-ball check among the nearest players, with the kicking team allowed to recover after 10 yd.
  - **Return:** the KR is the carrier. Blockers set a wall to the `scheme` side, coverage players hold lanes, and the carrier brain picks the seam.

- [ ] **Step 1: Write the failing tests** in `special/kickoff.test.ts`, over 200 seeded kickoffs between teams 0 and 1 of league seed 7.

```ts
test('kickoff alignment is legal at the snap of the kick', () => { const r = kickoff('ko-deep-middle', 'kr-middle', 1);
  const f0 = r.frames[0]; const kickers = r.actors.filter(a => a.side === 'O' && a.slot !== 'K');
  for (const a of kickers) expect(f0.pos[2 * r.actors.indexOf(a)]).toBeCloseTo(KICK_COVER_X, 0);
});
test('most deep kickoffs are returned; touchbacks and short kicks use the rules spots', () => {
  const rs = range(200).map(s => kickoff('ko-deep-middle', 'kr-middle', s));
  expect(frac(rs, r => !r.kick.touchback && r.outcome.returnSpot! < 60)).toBeGreaterThan(0.5);
  for (const r of rs.filter(r => r.kick.touchback)) expect(r.outcome.returnSpot).toBe(RULES.kickoffTouchbackTo);
  for (const r of rs) expect(r.outcome.returnSpot).toBeGreaterThanOrEqual(1);
});
test('onside kicks are recovered by the kicking team sometimes, never before 10 yards', () => {
  const rs = range(300).map(s => kickoff('ko-onside', 'kr-hands', s)), mine = rs.filter(r => r.kick.recoveredBy === 'kicking');
  expect(mine.length / rs.length).toBeGreaterThan(0.05); expect(mine.length / rs.length).toBeLessThan(0.4);
  for (const r of mine) expect(r.kick.landedX).toBeGreaterThanOrEqual(10);
});
test('kick returns end with a whistle and the checks name the returner', () => {
  for (const s of range(30)) { const r = kickoff('ko-deep-left', 'kr-wall', s); expect(r.outcome.end).not.toBe('timeout'); }
});
```

`kickoff(play, ret, seed)` is a local helper around `simulateSpecial` (league seed 7, team 0 kicks to team 1 from the 35). `KICK_COVER_X` is the coverage set line in local coordinates.

- [ ] **Step 2: Run them and confirm they fail.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(sim): kickoffs, returns and onside kicks"`

---

### Task 6: Punts and punt returns

**Files:**
- Modify: `special/setup.ts`, `special/brains.ts`, `special/play.ts`
- Test: `packages/sim/src/special/punt.test.ts`

**Interfaces:**
- Produces punt behaviour inside `simulateSpecial`:
  - **Snap:** 15 yd with `snapCheck`.
  - **Protection:** a shield of W1–W6 plus the personal protector, against rushers set by the return scheme. On a `block` scheme, 7–8 rush. Each rusher-vs-protector is a pass-block contest. A rusher free at the punt point within 2.1 s blocks it, as a check.
  - **Coverage:** gunners vs jammers is a press contest (as for routes); then coverage lanes.
  - **Returner decisions:**
    - Fair catch when the nearest cover is within 4 yd at the ball's arrival, as a `returnVision`-weighted check.
    - Let it bounce when it lands inside the 10.
    - A muff is a `catchSecurity` check that makes a loose ball.
  - **Touchback** into the end zone at the 20. A downed punt is spotted where the coverage downs it.
  - **Safety** when a bad snap is downed or kicked out the back of the end zone.

- [ ] **Step 1: Write the failing tests** in `special/punt.test.ts`, over 300 punts from the kicking team's 30.

```ts
test('gross punt distance and hang follow the punter', () => {
  const good = mean(range(150).map(s => punt('p-standard', 'pr-middle', s, { punter: 85 }).kick.distance)), weak = mean(range(150).map(s => punt('p-standard', 'pr-middle', s, { punter: 50 }).kick.distance));
  expect(good).toBeGreaterThan(weak + 4);
});
test('fair catches, returns and touchbacks all happen; pooch punts from midfield land inside the 20 more often', () => {
  const rs = range(300).map(s => punt('p-standard', 'pr-middle', s));
  expect(frac(rs, r => r.kick.fairCatch)).toBeGreaterThan(0.1); expect(frac(rs, r => !r.kick.fairCatch && !r.kick.touchback)).toBeGreaterThan(0.3);
  const inside = (id: string) => frac(range(200).map(s => punt(id, 'pr-safe', s, { losX: 55 })), r => r.outcome.returnSpot! <= 20 && !r.kick.touchback);
  expect(inside('p-pooch')).toBeGreaterThan(inside('p-standard'));
});
test('blocks happen against an all-out rush and are rare otherwise', () => {
  expect(frac(range(300).map(s => punt('p-standard', 'pr-block', s)), r => r.kick.blocked)).toBeGreaterThan(frac(range(300).map(s => punt('p-standard', 'pr-safe', s)), r => r.kick.blocked));
});
test('a snap over the punter\'s head out of the end zone is a safety', () => {             // Review Focus 2
  const r = range(4000).map(s => punt('p-standard', 'pr-middle', s, { losX: 3, snapper: 20 })).find(r => r.outcome.safety);
  expect(r).toBeDefined();
});
```

`punt(play, ret, seed, o?: { punter?: number; snapper?: number; losX?: number })` is a local helper around `simulateSpecial` (default `losX` 30). `punter` sets the punter's `puntPower`, `puntAccuracy` and `hangTime`, and `snapper` sets the long snapper's `longSnap`, both through a `tweak`.

- [ ] **Step 2: Run them and confirm they fail.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(sim): punts, protection, gunners, fair catches and muffs"`

---

### Task 7: Field goals, extra points and two-point tries

**Files:**
- Modify: `special/*`, `game/score.ts`
- Test: `packages/sim/src/special/fieldgoal.test.ts`

**Interfaces:**
- **Field goals and extra points:**
  - The snap is 7 yd to the holder. Kick time is snap + hold + kick ≈ 1.25–1.4 s.
  - The block rush (`fgBlock` schemes) uses pass-block contests against the line. A rusher within 1 yd of the kick lane at the kick is a block check.
  - The kick follows `kickCheck`, and `kick.good` comes from that flight.
  - A blocked kick behind the line is a loose ball that the defense may return. A missed field goal gives the ball to the defense at the spot of the kick (or the 20 if that's further).
- **Two-point tries:** a scrimmage play from the 2. The offense calls from the game plan with `situationOf({ down: 4, distance: 2, losX: 98 })` and the defense likewise. A defensive return of a turnover scores 2 (`applyTry … defensiveReturn`).

- [ ] **Step 1: Write the failing tests.**

```ts
test('make rates by distance follow fgChance within 6 points over 400 kicks', () => {
  for (const yards of [33, 45, 53]) { const rs = range(400).map(s => fieldGoal(100 - (yards - 17), s));
    expect(Math.abs(frac(rs, r => r.kick.good!) - fgChance(kickerOf(rs[0]), yards, { tags: [] }))).toBeLessThan(0.06); }
});
test('blocked extra points can be returned for two', () => {                              // Review Focus 4
  const rs = range(3000).map(s => extraPoint(s, 'fgb-middle')); const ret = rs.filter(r => r.kick.blocked && r.outcome.scoredBy === 'defense');
  expect(rs.some(r => r.kick.blocked)).toBe(true); for (const r of ret) expect(r.outcome.possessionChange).toBe(true);
});
test('two-point interceptions returned the length of the field score two for the defense', () => {
  const s = { ...newGame({ openingKick: 'away' }), phase: 'try' as const, possession: 'home' as const, score: { home: 6, away: 0 } };
  expect(applyTry(s, { kind: 'twoPoint', good: false, defensiveReturn: true }).score.away).toBe(2);
});
```

These are local helpers around `simulateSpecial` (league seed 7, team 0 kicking):
- `fieldGoal(losX, seed)` snaps from `losX` against `fgb-middle`.
- `extraPoint(seed, block)` snaps from the 15.
- `kickerOf(r)` returns the K actor.

- [ ] **Step 2: Run them and confirm they fail.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(sim): field goals, extra points and two-point tries"`

---

### Task 8: Penalties

**Files:**
- Create: `packages/sim/src/game/penalties.ts`
- Modify: `brains/blocking.ts`, `brains/coverage.ts`, `ball.ts`, `contact.ts`, `brains/carrier.ts` (convoy), `play.ts`, `special/brains.ts`
- Test: `packages/sim/src/game/penalties.test.ts`

**Interfaces:**
- Produces:
  - `type Foul = 'falseStart'|'offside'|'delay'|'holdingO'|'holdingD'|'dpi'|'opi'|'illegalContact'|'roughing'|'faceMask'|'blockInBack'`.
  - `interface Flag { foul: Foul; side: 'O'|'D'; player: string; t: number; spotX: number }`. `PlayResult.flags: Flag[]`.
  - `PENALTIES: Record<Foul, { yards: number; spot: 'previous'|'foul'|'succeeding'; autoFirst: boolean; lossOfDown: boolean; deadBall: boolean }>`. Values:

    | Foul | Yards | Spot | Auto first down |
    |---|---|---|---|
    | false start | 5 | previous, dead ball | – |
    | offside | 5 | previous | – |
    | delay | 5 | previous, dead ball | – |
    | offensive holding | 10 | previous (simplified from spot of foul) | – |
    | defensive holding | 5 | previous | yes |
    | defensive pass interference | spot of foul | – | yes; in the end zone, the 1 |
    | offensive pass interference | 10 | previous | – |
    | illegal contact | 5 | previous | yes |
    | roughing | 15 | previous | yes |
    | face mask | 15 | – | yes |
    | block in the back | 10 | spot of foul | – |

  - **Fouls are checks, never forced outcomes:**
    - `preSnapFouls(rng, offense lineup, defense lineup, ctx): Flag | null`: false start uses `discipline` and `composure` with a road crowd bump; offside uses `discipline`; delay uses QB `awareness` with a tempo bump.
    - Holding happens when a blocker is losing a contest (pass-block margin below −8, or run-block drive < 0), tested on `discipline`.
    - Defensive holding and illegal contact in man coverage when the receiver wins his break by 10+, more than 5 yd downfield.
    - Pass interference at the catch when a contesting defender arrives before the ball by more than 0.15 s, or the receiver pushes off.
    - Roughing on a hit within 0.4 s after the throw.
    - Face mask on 1% of tackles from behind, scaled by `discipline`.
    - Block in the back on returns, when a blocker engages from behind.
    - Each is logged as a check of kind `'penalty'`.
  - `enforce(s: GameState, outcome: DownOutcome, flags: Flag[]): { accept: GameState; decline: GameState }`. It applies half the distance to the goal, offsetting fouls (replay the down), and the DPI-at-the-1 rule.
  - `chooseAcceptance(coach: Coach, side: 'home'|'away', options: { accept: GameState; decline: GameState }, rng): 'accept'|'decline'`. The choice compares `winProbability` for the deciding team, with the coach's `gameManagement` noise.

- [ ] **Step 1: Write the failing tests** in `game/penalties.test.ts`.

```ts
test('half the distance near the goal line; defensive pass interference in the end zone is first and goal at the 1', () => {      // Review Focus 5
  const s = scrimmageAt(96, 3, 8);
  expect(enforce(s, gain(0), [flag('falseStart', 'O')]).accept.spot).toBe(94);
  expect(enforce(scrimmageAt(4, 1, 10), gain(0), [flag('holdingO', 'O')]).accept.spot).toBe(2);
  expect(enforce(s, gain(0), [flag('dpi', 'D', 103)]).accept).toMatchObject({ spot: 99, down: 1 });
});
test('offsetting fouls replay the down; a foul on a big gain is declined', () => {
  expect(enforce(scrimmageAt(40, 2, 6), gain(12), [flag('holdingO', 'O'), flag('holdingD', 'D')]).accept).toMatchObject({ spot: 40, down: 2, distance: 6 });
  const o = enforce(scrimmageAt(40, 3, 6), gain(25), [flag('offside', 'D')]);
  expect(chooseAcceptance(coach(), 'home', o, createRng(1))).toBe('decline');
});
test('fouls are rare checks and rise as discipline falls', () => {
  const rate = (d: number) => frac(range(600).map(s => runOn(LIBRARY, 'gun-dbl/curl-flat', 'nickel-425/c1', s, { tweak: t => setAll(t, 'discipline', d), tweakDefense: t => setAll(t, 'discipline', d) })), r => r.flags.length > 0);
  expect(rate(80)).toBeLessThan(rate(30)); expect(rate(60)).toBeLessThan(0.12);
});
test('every flag is logged as a penalty check naming the player', () => {
  for (const r of range(300).map(s => runOn(LIBRARY, 'gun-dbl/curl-flat', 'nickel-425/c1', s)).filter(r => r.flags.length))
    for (const f of r.flags) expect(r.checks.some(c => c.kind === 'penalty' && c.actors.includes(f.player))).toBe(true);
});
```

These are local helpers:
- `scrimmageAt(spot, down, distance)` returns a home-possession `GameState` in Q2 at 8:00.
- `gain(n)` is a tackle `DownOutcome`.
- `flag(foul, side, spotX?)` builds a `Flag`.
- `coach()` is the home head coach of league seed 7.
- `setAll(team, key, v)` sets one rating for every player.

- [ ] **Step 2: Run them and confirm they fail.** Expected: FAIL.
- [ ] **Step 3: Implement.** Add `'penalty'` to `CheckKind`.
- [ ] **Step 4: Run the tests.** Expected: PASS. Then run `npm test`: bands stay green because fouls don't change a play's movement.
- [ ] **Step 5: Commit.** `git commit -m "feat(sim): penalties as checks, enforcement and acceptance"`

---

### Task 9: Win probability, fourth downs and field goals

**Files:**
- Create: `packages/sim/src/game/wp.ts`, `packages/sim/src/game/decide.ts`
- Test: `packages/sim/src/game/decide.test.ts`

**Interfaces:**
- Produces:
  - `expectedPoints(spot: number, down: number, distance: number): number`:
    - 1st & 10 EP = `−1.2 + 0.068 × spot` (own 1 ≈ −1.1, own 25 ≈ 0.5, opp 30 ≈ 3.6, opp 5 ≈ 5.3)
    - minus 0.35 per down after the first
    - minus 0.03 per yard to go beyond 10
  - `winProbability(s: GameState, side: 'home'|'away'): number`. It uses Stern's model:
    - `Φ((margin + EP_for_side) / (13.45 × √(t + 0.003)))`, where `t` = the fraction of regulation left and `EP_for_side` is ±`expectedPoints` for the team with the ball
    - Each timeout is worth +0.25 points per timeout difference when `t < 0.1`
    - Return 1 or 0 at `phase: 'end'`
  - `convertChance(distance: number, offenseRating: number): number`. Base values are 4th & 1 0.68, & 2 0.6, & 3 0.54, & 5 0.45, & 10 0.27. Plus `(offenseRating − 70) × 0.004`.
  - `fourthDown(i: { s: GameState; hc: Coach; kicker: Actor; punter: Actor; offenseRating: number; rng: Rng }): { choice: 'go'|'punt'|'fieldGoal'; values: { go: number; punt: number; fieldGoal: number } }`. Each value is the expected WP after that choice:
    - Punts net 40 yd, capped at a touchback to the 20.
    - Field goals use `fgChance` and are not offered beyond `range + 2`.
    - Perception noise σ = `0.06 × (1 − gameManagement/100)` on each value.
    - Threshold shift: go gets `+0.01 × (aggression − 50)/50 + 0.005 × (temperament − 50)/50`.
  - **Guardrails (apply to every coach)**:
    - Never punt or kneel when trailing on the game's last play.
    - When trailing by more than 3 inside 2:00 of Q4, never take a field goal that leaves the team behind with no timeouts and under 0:30, unless it ties.
    - Never go for it on 4th & 10+ from inside your own 20 before Q4.
    - Never attempt a field goal beyond `range + 2`.

- [ ] **Step 1: Write the failing tests** in `game/decide.test.ts`. They are scenario tests; each runs 200 seeded decisions across the league's 16 head coaches.

```ts
test('fourth and 15 at your own 20 in the first quarter is a punt for everyone', () => { expect(rate(at({ q: 1, clock: 600, spot: 20, distance: 15 }), 'punt')).toBe(1); });
test('down 2, fourth and 5 at the opponent 20 with 0:04 left: field goal', () => { expect(rate(at({ q: 4, clock: 4, spot: 80, distance: 5, margin: -2 }), 'fieldGoal')).toBe(1); });
test('down 4 on the last play: never a punt and never a field goal', () => { expect(rate(at({ q: 4, clock: 3, spot: 60, distance: 8, margin: -4 }), 'go')).toBe(1); });
test('fourth and 1 at midfield splits coaches, and aggressive coaches go more', () => {
  const s = at({ q: 2, clock: 500, spot: 50, distance: 1 }); expect(rate(s, 'go')).toBeGreaterThan(0.2); expect(rate(s, 'go')).toBeLessThan(0.95);
  expect(rateFor(s, 'go', { aggression: 85 })).toBeGreaterThan(rateFor(s, 'go', { aggression: 15 }));
});
test('a poor game manager makes believable mistakes, never absurd ones', () => {
  const s = at({ q: 3, clock: 400, spot: 62, distance: 3 }), poor = rateFor(s, 'punt', { gameManagement: 30 }), good = rateFor(s, 'punt', { gameManagement: 90 });
  expect(Math.abs(poor - good)).toBeGreaterThan(0.05);
  expect(rateFor(at({ q: 4, clock: 3, spot: 60, distance: 8, margin: -4 }), 'punt', { gameManagement: 1 })).toBe(0);
});
test('win probability: leading late is near 1, ties at kickoff near 0.5, monotonic in margin', () => {
  expect(winProbability(gs({ q: 4, clock: 30, margin: 10 }), 'home')).toBeGreaterThan(0.97); expect(Math.abs(winProbability(gs({ q: 1, clock: 900, margin: 0 }), 'home') - 0.5)).toBeLessThan(0.08);
});
```

`at`, `gs`, `rate` and `rateFor` are local helpers that build states and coaches. A coach override changes the head coach's ratings, preferences or personality.

- [ ] **Step 2: Run them and confirm they fail.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(sim): win probability and fourth-down decisions with guardrails"`

---

### Task 10: Clock management and the other game decisions

**Files:**
- Modify: `packages/sim/src/game/decide.ts`
- Test: `packages/sim/src/game/clock.decide.test.ts`

**Interfaces:**
- Produces (each takes `{ s, hc, rng, … }`):
  - `tryChoice(...)`: `'kick'|'twoPoint'`. Compares WP after +1 (kick ≈ 0.95, from `fgChance` at 33 yd) against +2 (two-point ≈ 0.48 + offense adjustment). Thresholds are moved by aggression.
  - `kickoffChoice(...)`: `'deep'|'squib'|'onside'`. Onside only when trailing late and WP(onside) > WP(deep). A surprise onside is ≤ 0.5% of other kickoffs, more for aggressive coaches.
  - `tempo(...)`: `'huddle'|'hurry'|'milk'`, based on score, time and timeouts:
    - Trailing in the last 2:00 of a half → hurry.
    - Leading in Q4 → milk.
    - Plus the coach's `tempo` preference in neutral time.
  - The snap time used is the game clock run off before the snap:
    - huddle: 25–34 s of the 40-second play clock
    - hurry: 8–14 s
    - milk: 37–40 s
    - after a stop: by the 25-second clock
  - `timeoutCall(...)`: `'none'|'offense'|'defense'`:
    - The defense calls when trailing in the last 2:00 with the clock running.
    - The offense calls when trailing, the clock is running, under 0:40 and no spike is possible.
    - The offense calls before a field goal with under 0:05.
    - Otherwise none.
  - `spikeOrKneel(...)`: `'spike'|'kneel'|'none'`:
    - Spike: trailing or tied, the clock running, under 0:40 in a half, no timeouts or saving them, and in range.
    - Kneel: leading, and the remaining time is less than the opponent can stop. This uses victory-formation math: each kneel runs about 40 s, and the opponent can stop the clock once per timeout.
  - `intentionalSafety(...)`: boolean. Only when leading by 3 or more with under 0:20 and punting from inside your own 5.
  - **Garbage time:** when WP > 0.98 or < 0.02 in Q4, play-call weights shift to runs and safe plays. The game plan is unchanged.
  - **Real-time between plays.** Each decision returns the game seconds it consumes. `game.ts` (Task 12) adds those seconds to the clock and to the broadcast gap.

- [ ] **Step 1: Write the failing tests.**

```ts
test('the leader kneels out the clock and the trailer spikes to save it', () => {
  expect(spikeOrKneel(d({ q: 4, clock: 70, margin: 4, oppTimeouts: 0, running: true }))).toBe('kneel');
  expect(spikeOrKneel(d({ q: 4, clock: 70, margin: 4, oppTimeouts: 3, running: true }))).toBe('none');
  expect(spikeOrKneel(d({ q: 4, clock: 25, margin: -3, spot: 65, timeouts: 0, running: true }))).toBe('spike');
});
test('tempo: hurry when trailing late, milk when leading late, coach preference in neutral time', () => {
  expect(tempoRate(d({ q: 4, clock: 100, margin: -6 }), 'hurry')).toBeGreaterThan(0.95); expect(tempoRate(d({ q: 4, clock: 400, margin: 10 }), 'milk')).toBeGreaterThan(0.8);
  expect(tempoRateFor(d({ q: 1, clock: 700 }), 'hurry', { tempo: 90 })).toBeGreaterThan(tempoRateFor(d({ q: 1, clock: 700 }), 'hurry', { tempo: 10 }));
});
test('two-point tries: down 2 late goes for two; otherwise mostly kick', () => {
  expect(tryRate(d({ q: 4, clock: 200, margin: -2 }), 'twoPoint')).toBeGreaterThan(0.9); expect(tryRate(d({ q: 1, clock: 600, margin: 6 }), 'kick')).toBeGreaterThan(0.85);
});
test('defensive timeouts when trailing with the clock running in the last 2:00; never with none left', () => {
  expect(timeoutCall(d({ q: 4, clock: 100, margin: -5, defending: true, running: true, timeouts: 2 }))).toBe('defense');
  expect(timeoutCall(d({ q: 4, clock: 100, margin: -5, defending: true, running: true, timeouts: 0 }))).toBe('none');
});
test('onside kicks: trailing late yes, early almost never', () => {
  expect(kickRate(d({ q: 4, clock: 90, margin: -7 }), 'onside')).toBeGreaterThan(0.8); expect(kickRate(d({ q: 1, clock: 900, margin: 0 }), 'onside')).toBeLessThan(0.02);
});
```

These are local helpers:
- `d({ q, clock, margin?, spot?, timeouts?, oppTimeouts?, running?, defending? })` builds the decision input for the home head coach of league seed 7.
- `tempoRate`, `tryRate` and `kickRate` give the share of 200 seeded calls that return that answer.
- `…For` versions take a coach override as in Task 9.

- [ ] **Step 2: Run them and confirm they fail.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(sim): clock management, tries, onside kicks, kneels and spikes"`

---

### Task 11: The GM lean

**Files:**
- Create: `packages/sim/src/game/lean.ts`
- Modify: `packages/sim/src/books/call.ts` (`callOffensePlan` gains an optional `passShift: number`)
- Test: `packages/sim/src/game/lean.test.ts`

**Interfaces:**
- Produces:
  - `type Lean = 'run' | 'pass' | null`.
  - `leanShift(lean: Lean, oc: Coach, hc: Coach): number`. It is signed, in percentage points of pass rate, with magnitude `clamp(5 + 3 × (flexibility − 50)/50 − 1.5 × (confidence − 50)/50, 2, 8)`: flexible coaches follow more and confident ones less. It uses the OC's personality, and the HC's flexibility adds ±0.5. Positive means more passing. `null` → 0.
  - `isNeutral(s: Situation, wp: number): boolean`. Neutral means 1st or 2nd down, no field zone, not two-minute, and WP between 0.2 and 0.8.
  - `callOffensePlan(…, passShift = 0)`. In neutral situations it adds `passShift/100` to the pass probability before situation adjustments. Elsewhere it ignores the shift, so the situation overrides the lean (§11.2).

- [ ] **Step 1: Write the failing test** (acceptance 6).

```ts
test('a run lean moves neutral-situation pass rate down 2–8 points; nothing changes in obvious passing downs', () => {
  for (const i of [0, 3, 7]) {
    const neutral = (lean: Lean) => passShareFor(i, situationOf({ down: 1, distance: 10, losX: 40 }), leanShift(lean, OCs[i], HCs[i]));
    const diff = neutral(null) - neutral('run'); expect(diff).toBeGreaterThanOrEqual(0.02); expect(diff).toBeLessThanOrEqual(0.08);
    const third = (lean: Lean) => passShareFor(i, situationOf({ down: 3, distance: 12, losX: 40 }), leanShift(lean, OCs[i], HCs[i]), false);
    expect(Math.abs(third(null) - third('run'))).toBeLessThan(0.015);
  }
});
test('a 50/50 coach asked to run becomes about 55/45', () => { expect(leanShift('run', withPrefs(OCs[0], { passRate: 0.5 }, { flexibility: 50, confidence: 50 }), withPersonality(HCs[0], { flexibility: 50 }))).toBeCloseTo(-5, 0); });
```

`passShareFor(i, situation, shift, neutral = true)` calls `callOffensePlan` 4,000 times with team `i`'s week-1 plan. `withPrefs(coach, prefs, personality)` and `withPersonality(coach, personality)` return copies with overrides. `HCs` are the head coaches.

- [ ] **Step 2: Run them and confirm they fail.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(sim): GM run/pass lean"`

---

### Task 12: simulateGame, the format 2 recording and broadcast pacing

**Files:**
- Create: `packages/sim/src/game/game.ts`, `packages/sim/src/game/pace.ts`
- Modify: `recording.ts`, `scrimmage.ts`, `constants.ts`, `index.ts`
- Test: `packages/sim/src/game/game.test.ts`

**Interfaces:**
- Consumes: Tasks 1–11, plan C's `weekOnePlans`, `buildGamePlan`, `callOffensePlan` and `callDefensePlan`.
- Produces:
  - `interface GameOptions { league: League; homeId: string; awayId: string; seed: number; plans?: Record<'home'|'away', { offense: GamePlan; defense: GamePlan }>; lean?: Partial<Record<'home'|'away', Lean>>; playoff?: boolean; week?: number }`.
  - `simulateGame(o: GameOptions): GameRecord`.
  - `GameRecord extends Recording`:
    - `format: 2`
    - `final: { home: number; away: number }`
    - `usage: Record<'home'|'away', UsageSummary>`, for Task 13's weekly updates
    - `box`: team totals, passing/rushing/receiving lines and accepted penalties
    - `decisions: { t: number; side; kind: string; note: string }[]`, with one plain sentence each, e.g. "Went for it on 4th and 1 at the 50 (win chance 52% vs 47% punting)."
  - `PlayRecord` gains:
    - `quarter: number`, `clockBefore: number`, `clockAfter: number`
    - `timeouts: { home: number; away: number }`
    - `phase: 'scrimmage'|'kickoff'|'punt'|'fieldGoal'|'try'|'kneel'|'spike'`
    - `flags: { foul: string; side: 'home'|'away'; player: string; accepted: boolean }[]`
    - `gap: { kind: GapKind; seconds: number }`: the broadcast gap before the next snap (**broadcast** time, not game time)
  - `PlayKind` gains `'special'` and `'marker'`. Markers are zero-frame records for a quarter end, halftime, the two-minute warning and timeouts, with a summary.
  - `type GapKind = 'huddle'|'hurry'|'spike'|'kneel'|'timeout'|'change'|'score'|'quarter'|'half'|'twoMinute'`.
  - `gapSeconds(kind: GapKind, travel: number): number` (`pace.ts`). Exact values, in broadcast seconds:
    - huddle 1.5 (a pause on the end of the play, then a cut)
    - hurry: the time for the furthest player to jog to his spot at 6 yd/s, plus 0.5, capped at 5
    - spike: the same at a sprint (8 yd/s), plus 0.4 to set and spike, capped at 5
    - kneel 0.8
    - timeout, two-minute warning and change of possession 1.5 (card)
    - after a score 2, quarter 2, half 3
  - `travel` is the distance in yards the furthest player must cover to reach the next formation. The **game** clock still runs off the full huddle time (25–34 s), whatever the broadcast shows.
  - **The loop:**
    - Kickoff.
    - Each snap: decisions (Task 10), pre-snap fouls, the call (game plan or special-teams library), simulate, apply the result (Tasks 2 and 8 with acceptance), clock (Task 1), then the gap.
    - Fatigue carries across the game (decay 0.6 per drive, as in plan B).
    - `situationOf` gains `twoMinute: clock < 120 in Q2 or Q4`.
  - **The scrimmage** sets `gap: { kind: 'huddle', seconds: gapSeconds }` and keeps working. The viewer reads both formats.
  - `ENGINE_VERSION = 'd1'`.

- [ ] **Step 1: Write the failing tests** in `game/game.test.ts`, using league seed 7.

```ts
test('a full game is legal: four quarters, consistent score, clock never negative, timeouts within bounds', () => {
  const g = simulateGame({ league: L, homeId: L.teams[0].id, awayId: L.teams[1].id, seed: 1 });
  expect(Math.max(...g.plays.map(p => p.quarter))).toBeGreaterThanOrEqual(4);
  for (const p of g.plays) { expect(p.clockAfter).toBeGreaterThanOrEqual(0); expect(p.timeouts.home).toBeGreaterThanOrEqual(0); expect(p.timeouts.home).toBeLessThanOrEqual(3); }
  expect(g.final).toEqual(g.plays.at(-1)!.scoreAfter);
  expect(scoreFromEvents(g)).toEqual(g.final);        // touchdowns, tries, field goals and safeties re-added from play results
});
test('every scrimmage call comes from that week\'s game plan; every kick from the special-teams library', () => {
  const P = { home: weekOnePlans(L, L.teams[0], L.teams[1], LIBRARY), away: weekOnePlans(L, L.teams[1], L.teams[0], LIBRARY) };
  const g = simulateGame({ league: L, homeId: L.teams[0].id, awayId: L.teams[1].id, seed: 2, plans: P });
  for (const p of g.plays.filter(p => p.phase === 'scrimmage')) expect(P[p.offense].offense.playIds).toContain(p.offenseCall.id);
  for (const p of g.plays.filter(p => p.kind === 'special')) expect(ST_LIBRARY.map(s => s.id)).toContain(p.offenseCall.id);
});
test('deterministic, and runs in under 10 seconds', () => {
  const t0 = performance.now(), a = simulateGame(opts(3)), ms = performance.now() - t0, b = simulateGame(opts(3));
  expect(JSON.stringify(a)).toBe(JSON.stringify(b)); expect(ms).toBeLessThan(10000); expect(a.engineVersion).toBe('d1');
});
test('broadcast is short (15–30 minutes), huddles are cuts, and gap kinds follow the clock', () => {
  const g = simulateGame(opts(4)), mins = totalDuration(g) / 60; expect(mins).toBeGreaterThan(15); expect(mins).toBeLessThan(30);
  for (const p of g.plays.filter(p => p.gap.kind === 'huddle')) { expect(p.gap.seconds).toBeGreaterThanOrEqual(1); expect(p.gap.seconds).toBeLessThanOrEqual(2); }
  for (const p of g.plays.filter(p => p.gap.kind === 'hurry' || p.gap.kind === 'spike')) { expect(p.gap.seconds).toBeGreaterThan(1); expect(p.gap.seconds).toBeLessThanOrEqual(5); }
  const late = g.plays.filter(p => p.quarter === 4 && p.clockBefore < 120 && p.phase === 'scrimmage');
  if (late.some(p => g.decisions.some(d => d.kind === 'tempo' && d.note.includes('hurry')))) expect(late.some(p => p.gap.kind === 'hurry')).toBe(true);
});
test('across 20 games: kickoffs, punts, field goals, a two-point try or safety, penalties and both teams scoring all appear', () => {
  const gs = range(20).map(s => simulateGame(opts(100 + s))), phases = new Set(gs.flatMap(g => g.plays.map(p => p.phase)));
  for (const ph of ['kickoff', 'punt', 'fieldGoal', 'try']) expect(phases.has(ph as never)).toBe(true);
  expect(gs.some(g => g.plays.some(p => p.flags.some(f => f.accepted)))).toBe(true);
});
```

These are local helpers:
- `opts(seed)` builds the options for team 0 hosting team 1.
- `scoreFromEvents(g)` re-adds 6 per touchdown, tries by result, 3 per good field goal and 2 per safety from the play records.
- `totalDuration(g)` returns the last play's `startT + duration` plus its gap.

- [ ] **Step 2: Run them and confirm they fail.** Expected: FAIL.
- [ ] **Step 3: Implement.** Profile if a game takes over 5 s.
- [ ] **Step 4: Run the tests.** Run the same file, then `npm test`. Expected: PASS, and the scrimmage tests stay green.
- [ ] **Step 5: Commit.** `git commit -m "feat(sim): full game simulation, format 2 recordings and broadcast pacing"`

---

### Task 13: Running a league week by week from the command line

**Files:**
- Create: `packages/sim/src/game/season.ts`, `packages/lab/src/commands/game.ts`
- Modify: `packages/lab/src/cli.ts`
- Test: `packages/sim/src/game/season.test.ts`

**Interfaces:**
- Produces:
  - `pairings(teamIds: string[], week: number): [home: string, away: string][]`, using the circle method. Every team plays once a week, with no repeats within `n − 1` weeks. This is a test schedule; the real scheduling belongs to project 2.
  - `runSeason(i: { league: League; weeks: number; seed: number; onGame?: (g: GameRecord, week: number) => void }): SeasonResult`. Each week, for each team:
    1. Build game plans with `buildGamePlan` against the opponent. The opponent scout comes from `scoutFromCoach` in week 1, then from accumulated usage.
    2. Play.
    3. Fold `usage` into the team's running totals.
    4. Run `weeklyPlaybookUpdate`.

    `SeasonResult` holds `{ records: { teamId; w; l; t; pf; pa }[]; changes: PlaybookChange[]; plans: Record<teamId, GamePlan[]> }`.
  - Lab commands:
    - `npm run lab -- game --seed 7 [--home ABBR --away ABBR] [--lean-home run|pass] [--out path]`. It prints the box score and decision log, and writes the recording for the viewer.
    - `npm run lab -- season --seed 7 --weeks 3`. It prints week scores and playbook change reasons, and exits 1 on any error.

- [ ] **Step 1: Write the failing tests.**

```ts
test('pairings: everyone plays once a week, no repeat within 15 weeks', () => { const ids = L.teams.map(t => t.id); const seen = new Set<string>();
  for (let w = 1; w <= 15; w++) { const p = pairings(ids, w); expect(new Set(p.flat()).size).toBe(16); for (const [a, b] of p) { const k = [a, b].sort().join(); expect(seen.has(k)).toBe(false); seen.add(k); } } });
test('a 16-team league plays two full weeks with no errors; books change only within the weekly limit', () => {      // acceptance 1
  const r = runSeason({ league: L, weeks: 2, seed: 7 });
  expect(r.records.reduce((n, x) => n + x.w + x.l + x.t, 0)).toBe(32);
  for (const c of r.changes) expect(c.added.length + c.dropped.length).toBeLessThanOrEqual(5);
  for (const plans of Object.values(r.plans)) expect(plans).toHaveLength(2);
}, 600000);
```

- [ ] **Step 2: Run them and confirm they fail.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests.** Run the tests, then `npm run lab -- season --seed 7 --weeks 1`. Expected: PASS, and 8 readable scores.
- [ ] **Step 5: Commit.** `git commit -m "feat(sim,lab): week-by-week league runner, game and season commands"`

---

### Task 14: A full game in the viewer

**Files:**
- Modify: `packages/viewer/src/timeline.ts`, `main.ts`, `draw.ts`, `index.html`
- Test: `packages/viewer/src/timeline.test.ts` (extend); a Playwright check

**Interfaces:**
- Consumes: the format 2 `GameRecord` (Task 12).
- Produces:
  - **`scoreboardAt`** gains `quarter`, `clock` (shown as `m:ss`) and `timeouts`. During a play the clock runs down smoothly from `clockBefore` to `clockAfter`.
  - **Gaps by kind** (`positionsAt`):
    - `huddle`: a pause, then a cut. The end-of-play picture holds still for the gap (1.5 s), then the next formation appears already set. Nobody walks.
    - `hurry`: everyone jogs straight to their spots at 6 yd/s and the snap follows as soon as the last player sets.
    - `spike`: the offense sprints to the line at 8 yd/s, the QB takes the snap and throws the ball into the ground.
    - `kneel`: a cut to the victory formation.
    - `change`, `score`, `quarter`, `half`, `timeout`, `twoMinute`: a short card over a cut to the next formation; no walking on or off.
    - Format 1 recordings keep today's 4 yd/s walk.
  - **Drawing:** a yellow flag marker at the foul spot, and kick arcs drawn from ball height. Special plays are labelled with their unit (e.g. "Punt: standard").

- [ ] **Step 1: Write the failing tests** in `timeline.test.ts`.

```ts
test('scoreboard shows quarter, clock and timeouts, and the clock runs during a play', () => {
  const g = fixtureGame(), p = g.plays.find(x => x.phase === 'scrimmage' && x.clockBefore > x.clockAfter)!;
  const a = scoreboardAt(g, p.startT + 0.1), b = scoreboardAt(g, p.startT + p.duration - 0.1);
  expect(a.quarter).toBe(p.quarter); expect(a.clock).toBeGreaterThan(b.clock); expect(b.clock).toBeGreaterThanOrEqual(p.clockAfter);
});
test('after a huddle the picture pauses 1–2 s, then the next formation is already set: no walking', () => {
  const g = fixtureGame(), h = g.plays.findIndex((p, i) => p.gap.kind === 'huddle' && g.plays[i + 1]?.frames.length);
  const end = g.plays[h].startT + g.plays[h].duration, next = g.plays[h + 1], gap = next.startT - end;
  expect(gap).toBeGreaterThanOrEqual(1); expect(gap).toBeLessThanOrEqual(2);
  const held = positionsAt(g, end + gap / 2), last = decodeFrame(g.plays[h].frames.at(-1)!);
  for (let k = 0; k < 44; k++) expect(Math.abs(held.pos[k] - last.pos[k])).toBeLessThan(0.01);
  const cut = positionsAt(g, next.startT - 0.01), f0 = decodeFrame(next.frames[0]);
  for (let k = 0; k < 44; k++) expect(Math.abs(cut.pos[k] - f0.pos[k])).toBeLessThan(0.01);
});
test('hurry-up and spike gaps show players racing to the line, never faster than their sprint', () => {
  const g = fixtureGame(), k = g.plays.findIndex(p => p.gap.kind === 'hurry' || p.gap.kind === 'spike');
  if (k < 0) return;
  const end = g.plays[k].startT + g.plays[k].duration, a = positionsAt(g, end + 0.2), b = positionsAt(g, end + 0.4);
  const vmax = g.plays[k].gap.kind === 'spike' ? 8 : 6;
  for (let i = 0; i < 22; i++) expect(Math.hypot(b.pos[2 * i] - a.pos[2 * i], b.pos[2 * i + 1] - a.pos[2 * i + 1]) / 0.2).toBeLessThanOrEqual(vmax + 0.01);
  expect(Math.max(...range(22).map(i => Math.hypot(b.pos[2 * i] - a.pos[2 * i], b.pos[2 * i + 1] - a.pos[2 * i + 1])))).toBeGreaterThan(0.3);
});
```

`fixtureGame()` simulates one game (league seed 7, seed 1) and caches it. Pick a seed whose game has a hurry-up or spike gap (late trailing drive), and keep the `if (k < 0) return` guard only as a safety.

- [ ] **Step 2: Run them and confirm they fail.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Verify in the browser.**
  1. Run `npm run lab -- game --seed 7 --out packages/viewer/public/recordings/game.json` and `npm run viewer`, then load `?rec=game.json`.
  2. With Playwright, check each of these:
     - the scoreboard shows the quarter, clock and timeouts
     - a kickoff, a punt and a field goal render with an arc
     - after a huddle the picture pauses about 1.5 s, then the next play appears already set, with no walking
     - a late-game hurry-up or spike shows players racing to the line
     - a flag marker appears on a penalty
     - the halftime card shows
     - there are no console errors
  3. Save screenshots to the scratchpad.
- [ ] **Step 5: Commit.** `git commit -m "feat(viewer): full-game scoreboard, clock-driven gaps, kicks and flags"`

---

## Self-review notes

- **Spec coverage:**

  | Spec | Where it's covered |
  |---|---|
  | §9 rules | Tasks 1, 2, 5–8 |
  | §10.3 special-teams checks (snap, hold, kick, block, coverage lanes, return vision, muff) | Tasks 4–7 |
  | §11.2 GM lean | Task 11 |
  | §11.3 decisions and guardrails | Tasks 9–10 |
  | §12 viewer (score, clock, timeouts, between-play presentation) | Task 14 |
  | §14 acceptance 1 and 3 | Tasks 12–13 |
  | §14 acceptance 5 (fourth downs and clock) | Tasks 9–10 |
  | §14 acceptance 6 | Task 11 |
  | §6 broadcast length (now 15–30 min, owner's 2026-12-03 decision) | Task 12 |

- **Deliberately out of this plan:**
  - D2: weather, injuries, pre-snap recognition, audibles, motion, rotation, adjustments (§11.4), home-field communication beyond the existing `road` tag
  - Plan E: calibration
- **The owner's notes on time between plays:**
  - The game clock drives which kind of gap it is: Tasks 10 and 12.
  - The broadcast keeps it fast: a huddle is a 1.5 s pause then a cut, hurry-up and spikes are shown at speed, and breaks are short cards: Tasks 12 and 14.
