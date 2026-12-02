# Play Library, Playbooks and Game Plans Implementation Plan (Project 1, Plan C)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Grow the 8-play starter set into a library of about 450 offensive and 250 defensive plays. Give every coordinator a playbook made from their own tastes (≤300 offense / ≤150 defense) and a weekly game plan drawn from it (~150 / ~75). Add the weekly and offseason playbook changes. The scrimmage then calls plays only from each team's game plan.

**Architecture:** Plays are composed, not hand-listed. Each formation (~35, from a placement table) and each concept (~135, with routes given by receiver *role* such as "strong #2") are written once. A builder resolves every compatible formation × concept pair into the existing engine-facing `OffensePlay` and trims to the target count. Defensive plays are the same: fronts × coverage or pressure calls. The engine gains only what the library needs: more personnel groups, fronts, coverage shells, routes, run schemes, screens and play-action. Playbooks, game plans, scouting and calling live in a new `packages/sim/src/books/` folder. They are pure functions of coach, roster, library and seed.

**Tech Stack:** TypeScript monorepo (npm workspaces), Vitest, tsx. The packages are as plan B left them: `@fgm/core`, `@fgm/people`, `@fgm/sim`, `@fgm/lab` and `@fgm/viewer`.

**Spec:** `docs/superpowers/specs/2026-12-01-people-and-game-sim-design.md`, mainly §10.4 (play content), §7.4 (coaches) and §11.1 (playcalling).

## Global Constraints

- Plays are original, generic football concepts stored as data, and pass a validator: legal formation, every player assigned, reads valid (§10.4).
- Library: offense **420–480 plays** from about 35 formations. Concepts: about 70 pass, 30 run, 25 screen and play-action, 10 short-yardage. Defense **230–270 plays** from about 12 fronts (4-3, 3-4, nickel, dime and goal-line families) with about 22 coverages and 25 pressures (§10.4).
- Special-teams plays (about 25) are **out of scope** and move to plan D, which builds special teams.
- Playbook: offense **≤ 300**, defense **≤ 150**. Game plan: offense **145–155**, defense **70–80**, and only game-plan plays can be called in a game.
- Both layers must cover every down-and-distance, field zone and personnel need. The validator rejects gaps.
- Playbook changes: in season, a coordinator adds plus drops **at most 5 plays a week** in total. In the offseason, at most **half** of the book is replaced. The game plan is rebuilt every week. Nothing changes during a game. Every playbook change is logged with a short reason.
- **No coach labels anywhere:** no scheme names or archetypes in data, output or text (owner rule, §7.4). A coach's tastes are hidden numbers.
- Traits never change a call. All rating use goes through `effective()` in `ratings.ts` (plan B rule).
- `@fgm/sim` stays pure: no `Math.random`, `Date`, IO or network. Same inputs and seed give the same output.
- `ENGINE_VERSION` becomes `'c1'` (Task 14).
- Plan B's `bands.test.ts` keeps running on `CORE_LIBRARY` and must stay green. Calibration against real ranges is plan E.
- Pre-snap motion stays out of scope here. The coaches' `motion` preference only weights motion-friendly formations (bunch, stack, trips) for now.

## Review Focus

1. **Formations on a hash, flipped.** Bunch or trips toward the boundary at losY ±3.08, with or without `flip`, must keep every player in bounds (|y| ≤ 25.5) and no two players closer than 0.9 yd (QB–C under center excepted). Test in Task 8.
2. **A roster that can't fill a personnel group.** For example 13 personnel with two healthy TEs, or 00 personnel with four WRs. The lineup must still fill all 11 slots with distinct players, using the best fallback. Test in Task 1.
3. **A defensive coordinator whose scheme doesn't match the depth chart** (3-4 coordinator, 4-3 depth chart after a coaching change). Every front must still fill 11 distinct players. Test in Task 2.
4. **A game plan with no history:** week 1, no opponent scout, no previous plan, empty usage. It must still build a valid plan. Test in Task 12.
5. **A situation where the plan has no exactly-fitting play** (for example 4th and goal at the 1). Calling falls back through the defined order and never throws or returns a play outside the plan. Test in Task 14.

---

## File Structure

```
packages/sim/src/
  playbook/
    schema.ts          MODIFY  Personnel (moved here), slotRole, PERSONNEL_SLOTS, Formation.family/backfield,
                               OffensePlay additions, RunConcept, Front.group/scheme, DefenseCall.frontId…, validateLibrary
    formations.ts      CREATE  placement table + buildFormation
    routes.ts          MODIFY  10 new route shapes
    align.ts           MODIFY  slot roles instead of literal slot lists; DB and goal-line alignment
    core.ts            MODIFY  migrate CORE_LIBRARY to the new schema (same 8 plays, 4 fronts, 6 calls)
    situations.ts      CREATE  situation lists, fit rules, situationOf
    library/
      formations.ts    CREATE  ~35 formation descriptors
      pass.ts          CREATE  pass, play-action and screen concepts (by role)
      run.ts           CREATE  run and short-yardage concepts
      fronts.ts        CREATE  ~12 fronts (Task 2)
      calls.ts         CREATE  ~22 coverages + ~25 pressures
      build.ts         CREATE  role resolution, compatibility, trimming → Library
      index.ts         CREATE  export const LIBRARY
  actors.ts            MODIFY  offenseLineup for 9 personnel groups; defenseLineup(team, front, fatigue)
  rules/runblock.ts    MODIFY  duo, counter, trap, iso, toss, draw, sneak, qbDraw, dive
  rules/protection.ts  MODIFY  blitz tokens, drop options, rush 3–7, max protection
  rules/coverage.ts    MODIFY  c6, c2man, tampa2, press, rotation, spy
  brains/screen.ts     CREATE  screen release blocking, screen target
  brains/qb.ts         MODIFY  screen throw, play-action fake, boot, QB carriers
  brains/carrier.ts    MODIFY  FB/QB carriers, toss pitch, draw delay
  brains/coverage.ts   MODIFY  run-fake bite for second-level defenders; spy brain
  setup.ts             MODIFY  wire the above
  smoke.ts             CREATE  library smoke runner + invariants
  books/
    taste.ts           CREATE  hidden offense/defense tastes from coach + seeded noise
    fit.ts             CREATE  rosterFit(team)
    playbook.ts        CREATE  Playbook type, generatePlaybook, validatePlaybook
    scout.ts           CREATE  OpponentScout, scoutFromCoach, UsageSummary, isSuccess
    gameplan.ts        CREATE  GamePlan, buildGamePlan, validateGamePlan
    changes.ts         CREATE  PlaybookChange, weeklyPlaybookUpdate, offseasonRebuild
    call.ts            CREATE  callOffensePlan, callDefensePlan
  calls.ts             MODIFY  rename to callCoreOffense/callCoreDefense (kept for stats/bands on CORE_LIBRARY)
  scrimmage.ts         MODIFY  plays from game plans; LIBRARY default
  index.ts             MODIFY  export the new public API
packages/lab/src/commands/
  library-check.ts     CREATE
  playbook.ts          CREATE  `playbook` (one team) and `playbooks` (league comparison)
```

Test files sit beside their sources, as in plan B. Run a single file with `npx vitest run <path>` and everything with `npm test`.

---

### Task 1: Personnel groups, slot roles and the formation builder

**Files:**
- Modify: `packages/sim/src/playbook/schema.ts`, `packages/sim/src/actors.ts`, `packages/sim/src/playbook/align.ts`, `packages/sim/src/rules/runblock.ts`, `packages/sim/src/brains/coverage.ts`, `packages/sim/src/testkit.ts`
- Create: `packages/sim/src/playbook/formations.ts`
- Test: `packages/sim/src/playbook/formations.test.ts`, `packages/sim/src/actors.test.ts`

**Interfaces:**
- Produces:
  - `type Personnel = '10'|'11'|'12'|'13'|'21'|'22'|'23'|'01'|'00'`, now in `schema.ts` and re-exported from `actors.ts`.
  - `PERSONNEL_SLOTS: Record<Personnel, string[]>`.
  - `type SlotRole = 'QB'|'OL'|'WR'|'TE'|'RB'|'FB'`, with `slotRole(slot: string): SlotRole`.
  - `ELIGIBLE` gains `H3` and `Y3`.
  - `Formation` gains `family: FormationFamily` and `backfield: 'under'|'gun'|'pistol'`. `under` stays, derived as `backfield === 'under'`.
  - `type FormationFamily = 'spread'|'trips'|'bunch'|'empty'|'ace'|'twoTE'|'pistol'|'iForm'|'split'|'heavy'|'goalLine'`.
  - `type Place = 'wide'|'wideOff'|'slot'|'slotLine'|'inline'|'wing'|'flex'|'bunchPoint'|'bunchOut'|'bunchIn'|'tripsOut'|'stack'`.
  - `buildFormation(d: { id: string; name: string; personnel: Personnel; backfield: 'under'|'gun'|'pistol'; family: FormationFamily; backs: 'gunR'|'gunL'|'pistol'|'single'|'i'|'offsetStrong'|'offsetWeak'|'split'|'none'; place: Record<string, [Place, 'L'|'R']> }): Formation`.

PERSONNEL_SLOTS (exact): `10: X Z H H2 RB` · `11: X Z H Y RB` · `12: X Z Y Y2 RB` · `13: X Y Y2 Y3 RB` · `21: X Z Y FB RB` · `22: X Y Y2 FB RB` · `23: Y Y2 Y3 FB RB` · `01: X Z H H2 Y` · `00: X Z H H2 H3`.

Placement table, right side. Left mirrors y. `x` is negative: behind the line of scrimmage.

| Place | x | y | On line |
|---|---|---|---|
| wide | -0.6 | 19 | yes |
| wideOff | -1.4 | 18.5 | no |
| slot | -1.4 | 9.5 | no |
| slotLine | -0.6 | 9.5 | yes |
| inline | -0.8 | 5.3 | yes |
| wing | -1.6 | 6.6 | no |
| flex | -1.4 | 7.8 | no |
| bunchPoint | -0.6 | 8.4 | yes |
| bunchOut | -1.7 | 9.6 | no |
| bunchIn | -1.7 | 7.2 | no |
| tripsOut | -1.4 | 14 | no |
| stack | -1.9 | 19 | no (behind a `wide`) |

| Backs | Positions |
|---|---|
| gunR | QB (-5.2, 0), RB (-5.4, +1.9) |
| gunL | QB (-5.2, 0), RB (-5.4, -1.9) |
| pistol | QB (-4.2, 0), RB (-7.2, 0) |
| single | QB (-1.2, 0), RB (-6.3, 0) |
| i | QB (-1.2, 0), FB (-4, 0), RB (-6.6, 0) |
| offsetStrong | QB (-1.2, 0), FB (-4, +1.6), RB (-6.6, 0) |
| offsetWeak | QB (-1.2, 0), FB (-4, -1.6), RB (-6.6, 0) |
| split | QB (-1.2, 0), RB (-5.3, +2.2), FB (-5.3, -2.2) |
| none | QB (-5.2, 0) |

OL slots are unchanged from `core.ts`.

- [ ] **Step 1: Write the failing tests** in `formations.test.ts`.

```ts
test('every personnel slot has a role and the groups are exact', () => {
  expect(PERSONNEL_SLOTS['13']).toEqual(['X', 'Y', 'Y2', 'Y3', 'RB']);
  expect(PERSONNEL_SLOTS['23']).toEqual(['Y', 'Y2', 'Y3', 'FB', 'RB']);
  expect(PERSONNEL_SLOTS['00']).toEqual(['X', 'Z', 'H', 'H2', 'H3']);
  for (const slots of Object.values(PERSONNEL_SLOTS)) for (const s of slots) expect(['WR', 'TE', 'RB', 'FB']).toContain(slotRole(s));
  expect(slotRole('LT')).toBe('OL'); expect(slotRole('QB')).toBe('QB');
});
test('buildFormation: trips right is legal and strong right', () => {
  const f = buildFormation({ id: 't', name: 'Shotgun Trips Right', personnel: '11', backfield: 'gun', family: 'trips', backs: 'gunL',
    place: { X: ['wide', 'L'], Y: ['inline', 'R'], H: ['slot', 'R'], Z: ['wideOff', 'R'] } });
  expect(validateLibrary({ formations: [f], offense: [], fronts: [], defense: [] })).toEqual([]);
  expect(strongSide(alignOffense(f, 0), 0)).toBe(1);
});
test('buildFormation with 8 on the line fails validation', () => {
  const f = buildFormation({ id: 'bad', name: 'Bad', personnel: '11', backfield: 'gun', family: 'spread', backs: 'gunR',
    place: { X: ['wide', 'L'], Y: ['inline', 'R'], H: ['slotLine', 'R'], Z: ['wide', 'R'] } });
  expect(validateLibrary({ formations: [f], offense: [], fronts: [], defense: [] }).join()).toMatch(/7 on the line/);
});
```

In `actors.test.ts` (Review Focus 2):

```ts
test('offenseLineup fills every personnel group with 11 distinct players, even from a minimum roster', () => {
  const team = generateLeague(7, 16).teams[0];
  const lean = { ...team, players: trimToMinimums(team) };   // testkit: keep 2 TE, 4 WR, 2 RB/FB… per spec §8 minimums
  for (const t of [team, lean]) for (const p of Object.keys(PERSONNEL_SLOTS) as Personnel[]) {
    const m = offenseLineup(t, p, new Map());
    expect([...m.keys()].sort()).toEqual(['QB', 'LT', 'LG', 'C', 'RG', 'RT', ...PERSONNEL_SLOTS[p]].sort());
    expect(new Set([...m.values()].map(x => x.id)).size).toBe(11);
  }
});
```

- [ ] **Step 2: Run them and confirm they fail.** Run `npx vitest run packages/sim/src/playbook/formations.test.ts packages/sim/src/actors.test.ts`. Expected: FAIL. `buildFormation`, `slotRole` and `trimToMinimums` don't exist yet.
- [ ] **Step 3: Implement.**
  - `slotRole`: `X Z H H2 H3`→WR, `Y Y2 Y3`→TE, `RB`, `FB`, `LT LG C RG RT`→OL, `QB`.
  - `trimToMinimums(team)`: goes in `testkit.ts`. It keeps the top players by overall up to the §8 minimums for each position.
  - `offenseLineup`: fills TE slots from `TE1, TE2, …` and WR slots from `WR1…`. Then it falls back to the best overall at that slot's role.
  - Replace the literal slot lists with `slotRole` checks in:
    - `align.ts`: `ELIGIBLE`, and the TE test in `techniqueY`.
    - `runblock.ts`: TE and WR loops.
    - `brains/coverage.ts:68`: the receiver list.
  - `buildFormation`: builds the slots from the two tables. `validateLibrary` keeps its existing checks and adds "family and backfield present".
  - `CORE_LIBRARY` formations: add `family` and `backfield`.
- [ ] **Step 4: Run the tests.** Run `npx vitest run packages/sim/src/playbook packages/sim/src/actors.test.ts`. Expected: PASS. Then run `npm test`. Expected: all 140 pass.
- [ ] **Step 5: Commit.** `git commit -m "feat(sim): nine personnel groups, slot roles, formation builder"`

---

### Task 2: Fronts, defensive personnel and the call migration

**Files:**
- Modify: `schema.ts`, `actors.ts`, `align.ts`, `play.ts`, `setup.ts`, `rules/protection.ts`, `rules/coverage.ts`, `core.ts`, `testkit.ts`
- Create: `packages/sim/src/playbook/library/fronts.ts`
- Test: `packages/sim/src/fronts.test.ts`

**Interfaces:**
- Consumes: `slotRole`, `Personnel` (Task 1).
- Produces:
  - `Front` gains `group: 'base'|'nickel'|'dime'|'goalLine'` and `scheme: '4-3'|'3-4'|'any'`.
  - `FrontRole` gains `'DB'` (the dime back).
  - `DefenseCall.front` is replaced by `frontId: string`.
  - `frontOf(lib: Library, call: DefenseCall): Front` replaces `resolveFront`.
  - `defenseLineup(team: Team, front: Front, fatigue): Map<string, Player>`.
  - `FRONTS: Front[]`, about 12, from `library/fronts.ts`.
  - testkit: `runOn(lib: Library, playId: string, callId: string, seed: number, o?: { losX?: number; losY?: number; down?: 1|2|3|4; distance?: number; flip?: boolean; tweak?: (t: Team) => Team }): PlayResult`. It uses league seed 7, team 0 on offense and team 1 on defense.

Fronts:

| id | group | scheme | Shape |
|---|---|---|---|
| 43-over | base | 4-3 | existing |
| 43-under | base | 4-3 | 3-tech weak, 1-tech strong, SLB on the line strong |
| 43-wide | base | 4-3 | ends at 9-tech |
| 34-odd | base | 3-4 | existing |
| 34-tite | base | 3-4 | 4i–0–4i, OLBs 9-tech |
| nickel-425 | nickel | 4-3 | existing |
| nickel-335 | nickel | 3-4 | existing |
| nickel-245 | nickel | 3-4 | two down, two stand-up edges |
| dime-416 | dime | any | 4 DL, 1 LB, CB1 CB2 NB DB FS SS |
| dime-326 | dime | any | 3 DL, 2 LB |
| gl-62 | goalLine | any | 6 on the line (DT3 and EDGE fill), 2 LB, 2 CB, 1 S |
| bear-46 | base | any | both guards and center covered, SS in the box |

Lineup fill:
- Each front slot draws from `team.depth.defense[slot]` when that key exists.
- Otherwise it draws from the best available player by the slot role's positions:
  - DL: IDL, then EDGE
  - EDGE: EDGE, then LB
  - LB: LB
  - CB, NB and DB: CB, then S
  - S: S, then CB
- No player is used twice.

- [ ] **Step 1: Write the failing tests** in `fronts.test.ts`.

```ts
const L = generateLeague(7, 16), t43 = L.teams.find(t => !('NT' in t.depth.defense))!, t34 = L.teams.find(t => 'NT' in t.depth.defense)!;
test('every front fills 11 distinct players for 4-3 and 3-4 depth charts', () => {        // Review Focus 3
  for (const front of FRONTS) for (const team of [t43, t34]) {
    const m = defenseLineup(team, front, new Map());
    expect([...m.keys()].sort()).toEqual(front.slots.map(s => s.slot).sort());
    expect(new Set([...m.values()].map(p => p.id)).size).toBe(11);
  }
});
test('dime back is a defensive back; goal line has at least 6 on the line', () => {
  const dime = FRONTS.find(f => f.id === 'dime-416')!, m = defenseLineup(t43, dime, new Map());
  expect(['CB', 'S']).toContain(m.get('DB')!.position);
  expect(FRONTS.find(f => f.id === 'gl-62')!.slots.filter(s => s.depth <= 1.5 && (s.role === 'DL' || s.role === 'EDGE')).length).toBeGreaterThanOrEqual(6);
});
test('a dime call puts six defensive backs on the field and the play runs', () => {
  const lib = withFront(CORE_LIBRARY, 'c1-man', 'dime-416');      // testkit: same call id, frontId swapped, FRONTS added to lib.fronts
  const r = runOn(lib, 'verts-2x2', 'c1-man', 1);
  expect(defSlots(r).filter(s => ['CB1', 'CB2', 'NB', 'DB', 'FS', 'SS'].includes(s))).toHaveLength(6);
  expect(r.outcome.end).not.toBe('timeout');
});
```

- [ ] **Step 2: Run them and confirm they fail.** Run `npx vitest run packages/sim/src/fronts.test.ts`. Expected: FAIL (no `FRONTS`, wrong `defenseLineup` signature).
- [ ] **Step 3: Implement.**
  - Migrate `DefenseCall` to `frontId`. `CORE_LIBRARY` calls keep their ids:
    - 'base' calls point at `43-over`.
    - 'nickel' calls point at `nickel-425`.
    - Ruling for plan B parity: a team with a 3-4 depth chart used to get `34-odd` / `nickel-335`. In `CORE_LIBRARY` only, `frontOf` keeps that remap.
  - `alignDefense` aligns:
    - `DB` over the third receiver from the strong side, at 6 yd. With no third receiver it plays robber depth at 9 yd.
    - Goal-line fronts squeeze safeties to 5 yd.
  - `setup.ts`: `DB` takes coverage brains.
  - `withFront` and `defSlots` (the defensive slot names in `r.actors`): small testkit helpers.
- [ ] **Step 4: Run the tests.** Run `npx vitest run packages/sim/src/fronts.test.ts`, then `npm test`. Expected: PASS, with bands still green.
- [ ] **Step 5: Commit.** `git commit -m "feat(sim): twelve fronts, dime and goal-line personnel, calls name their front"`

---

### Task 3: Coverage shells and pressure options

**Files:**
- Modify: `schema.ts`, `rules/protection.ts`, `rules/coverage.ts`, `align.ts`, `brains/coverage.ts`, `setup.ts`
- Test: `packages/sim/src/coverage.test.ts` (extend)

**Interfaces:**
- Consumes: `Front`, `frontOf` (Task 2).
- Produces:
  - `Shell = 'c0'|'c1'|'c2'|'c3'|'c4'|'c6'|'c2man'|'tampa2'`.
  - `BlitzToken = 'LB'|'NB'|'SS'|'FS'|'CB'|'DB'`.
  - `DefenseCall` gains:
    - `rush: 3|4|5|6|7`
    - `drop?: 'strongEnd'|'weakEnd'`, replacing `dropStrongEnd`
    - `press?: boolean`
    - `rotate?: 'strong'|'weak'`
    - `spy?: boolean`
    - `family: 'coverage'|'pressure'`
  - New landmark: `deepHole: { x: 15, y: 0 }`, counted as deep by `isDeep`.

Rules:

| Shell | Deep defenders | Under |
|---|---|---|
| c6 | strong CB and S quarters, weak S deep half | weak CB flat |
| tampa2 | as c2, plus the middle-most LB carries to `deepHole` | rest |
| c2man | as c2 | every eligible receiver manned by the nearest free non-DL; leftovers are robbers |
| c3 `rotate:'weak'` | SS to `deepM` | FS to the weak curl |

- `press`: CB depth 1.2 for every shell. Corners are in man in c0, c1 and c2man. In zone shells they press and then bail to their landmark.
- `spy`: one free LB, the nearest to the ball, gets `{ kind: 'spy' }`. The spy brain mirrors the QB's y at 5–7 yd depth and becomes a pursuer on a scramble.
- Token `CB`: the corner on the strong side rushes, and in zone shells the strong safety takes his landmark.

- [ ] **Step 1: Write the failing tests.** Formation `gun-11-2x2`, front `nickel-425`, `losY` 0.

```ts
test.each([['c0', 0], ['c1', 1], ['c2', 2], ['c3', 3], ['c4', 4], ['c6', 3], ['tampa2', 3], ['c2man', 2]] as const)('%s has %i deep defenders', (shell, n) => {
  const a = assign({ shell, rush: shell === 'c0' ? 6 : 4, blitzers: shell === 'c0' ? ['LB', 'NB'] : [] });
  expect(Object.values(a).filter(c => c.kind === 'zone' && isDeep(c.landmark)).length).toBe(n);
});
test('man shells leave no eligible receiver unaccounted', () => {
  for (const shell of ['c0', 'c1', 'c2man'] as const) { const a = assign({ shell, rush: shell === 'c0' ? 6 : 4, blitzers: shell === 'c0' ? ['LB', 'NB'] : [] });
    for (const r of ['X', 'Z', 'H', 'Y', 'RB']) expect(Object.values(a).some(c => c.kind === 'man' && c.target === r), `${shell} ${r}`).toBe(true); }
});
test('rush count equals call.rush from 3 to 7 and every defender is assigned', () => {
  for (const rush of [3, 4, 5, 6, 7] as const) { const a = assign({ shell: rush >= 6 ? 'c0' : 'c3', rush, blitzers: ['LB', 'NB', 'SS', 'CB'], drop: rush === 3 ? 'weakEnd' : undefined });
    expect(Object.values(a).filter(c => c.kind === 'rush').length).toBe(rush); expect(Object.keys(a).length).toBe(11); }
});
test('press puts corners at 1–1.5 yd, off coverage at 5 or more', () => { expect(cbDepth({ shell: 'c3', press: true })).toBeLessThanOrEqual(1.5); expect(cbDepth({ shell: 'c3' })).toBeGreaterThanOrEqual(5); });
test('c3 rotate weak sends the free safety down and the strong safety to the middle', () => {
  const a = assign({ shell: 'c3', rotate: 'weak' }); expect(a.SS).toEqual({ kind: 'zone', landmark: 'deepM' }); expect(isDeep((a.FS as { landmark: Landmark }).landmark)).toBe(false);
});
test('spy assigns exactly one linebacker to spy', () => { expect(Object.values(assign({ shell: 'c1', spy: true })).filter(c => c.kind === 'spy').length).toBe(1); });
```

`assign(partial)` is a local helper. It builds a full `DefenseCall` with defaults and calls `assignCoverage`.

- [ ] **Step 2: Run them and confirm they fail.** Run `npx vitest run packages/sim/src/coverage.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the rules above in `rushersFor`, `assignCoverage`, `alignDefense` and the spy brain. Migrate `c3-fire` in `CORE_LIBRARY` to `drop: 'strongEnd'`.
- [ ] **Step 4: Run the tests.** Run `npx vitest run packages/sim/src/coverage.test.ts`, then `npm test`. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(sim): c6, tampa 2, 2-man, press, rotation, spy and 3–7 man pressures"`

---

### Task 4: New routes

**Files:**
- Modify: `packages/sim/src/playbook/routes.ts`
- Test: `packages/sim/src/playbook/playbook.test.ts` (extend)

**Interfaces:**
- Produces: these names added to `ROUTE_NAMES`: `'hitch'|'fade'|'swing'|'arrow'|'stick'|'postCorner'|'sluggo'|'bubble'|'tunnel'|'sit'`.

Default depths: hitch 6, fade 0, swing 0, arrow 0, stick 5, postCorner 12, sluggo 2, bubble 0, tunnel 0, sit 8.

- [ ] **Step 1: Write the failing tests.** Receiver aligned at y = 15 (right). `out` = +y.

```ts
const p = (r: RouteName, y = 15) => routePath(r, undefined, y);
test('hitch comes back toward the line', () => { const w = p('hitch'); expect(w.at(-1)!.x).toBeLessThan(Math.max(...w.map(q => q.x))); expect(Math.max(...w.map(q => q.x))).toBeLessThanOrEqual(7); });
test('fade finishes deep near the sideline', () => { const e = p('fade').at(-1)!; expect(e.x).toBeGreaterThanOrEqual(25); expect(e.y).toBeGreaterThanOrEqual(21); });
test('swing and bubble start behind the line moving outside', () => { for (const r of ['swing', 'bubble'] as const) { const w = p(r, 5); expect(w[0].x).toBeLessThan(0); expect(w.at(-1)!.y).toBeGreaterThan(w[0].y); } });
test('tunnel comes back inside behind the line', () => { const w = p('tunnel'); expect(w.at(-1)!.x).toBeLessThanOrEqual(0); expect(w.at(-1)!.y).toBeLessThan(15); });
test('arrow ends in the flat within 6 yards', () => { const e = p('arrow', 3).at(-1)!; expect(e.x).toBeLessThanOrEqual(6); expect(e.y).toBeGreaterThan(8); });
test('post-corner breaks inside then outside; sluggo breaks inside then goes deep', () => {
  const pc = p('postCorner'); expect(pc[1].y).toBeLessThan(15); expect(pc.at(-1)!.y).toBeGreaterThan(pc[1].y);
  const sl = p('sluggo'); expect(sl[1].y).toBeLessThan(15); expect(sl.at(-1)!.x).toBeGreaterThanOrEqual(30);
});
test('stick and sit settle short of their depth + 1', () => { for (const r of ['stick', 'sit'] as const) expect(Math.max(...p(r).map(q => q.x))).toBeLessThanOrEqual((r === 'stick' ? 5 : 8) + 1); });
```

- [ ] **Step 2: Run them and confirm they fail.** Run `npx vitest run packages/sim/src/playbook/playbook.test.ts`. Expected: FAIL (unknown route names).
- [ ] **Step 3: Implement** the shapes in `SHAPES` and `DEFAULT_DEPTH`. `swing`, `bubble` and `tunnel` waypoints may have negative `dx`.
- [ ] **Step 4: Run the tests.** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(sim): ten more routes"`

---

### Task 5: Run schemes and carriers

**Files:**
- Modify: `schema.ts`, `rules/runblock.ts`, `brains/carrier.ts`, `brains/qb.ts`, `ball.ts`, `setup.ts`
- Test: `packages/sim/src/blocking.test.ts`, `packages/sim/src/carrier.test.ts` (extend)

**Interfaces:**
- Consumes: `runOn` (Task 2).
- Produces:
  - `RunConcept` adds `'duo'|'counter'|'trap'|'iso'|'toss'|'draw'|'sneak'|'qbDraw'|'dive'`.
  - `OffensePlay.run.carrier: 'RB'|'FB'|'QB'`.
  - Ball mode `'pitch'`: a short flight caught with a `mesh` check. Base success is 0.985, scaled by the carrier's `ballSecurity`.

Blocking rules:

| Scheme | Rule |
|---|---|
| duo | Like inside zone, but no lateral step (`dir` y ≤ 0.3). Covered linemen double the down linemen and climb to the LBs. |
| counter | The backside guard pulls to kick out the first defender outside the play-side tackle. The backside tackle (or FB/H-back if present) pulls to lead up to the LB. Play-side blockers down-block. |
| trap | The backside guard pulls to the first DL past the center on the aim side, and nobody else blocks that DL. Others block down or climb. |
| iso | OL man-block the down linemen. The FB leads on the aim-side LB, and no OL takes that LB. |
| toss | Outside zone blocking. The QB pitches at the snap and the carrier aims 8 yd outside. |
| draw | OL pass-set for 0.6 s, then run-block as inside zone. The QB drops 2 yd and hands off at ≥ 0.8 s. |
| sneak | The QB is the carrier at the snap. OL wedge forward (`dir` x ≥ 0.9, at most 0.2 lateral). |
| qbDraw | Like draw, but the QB keeps it after 0.9 s. |
| dive | The FB takes the handoff 1 s faster than the RB would. Blocking is iso without a lead. |

- [ ] **Step 1: Write the failing tests.** Rule tests use `alignedWorld` from testkit with `i-21` vs `43-over`.

```ts
test('counter pulls or wraps two blockers to the play side', () => { const b = rules('counter', 2.8); expect(b.filter(x => x.kind === 'pull' || x.kind === 'lead').length).toBeGreaterThanOrEqual(2); expect(b.some(x => x.kind === 'pull' && (x.blocker === 'LG' || x.blocker === 'RG'))).toBe(true); });
test('trap: one guard pulls to the first lineman past the center and nobody else blocks him', () => {
  const b = rules('trap', 1.5), pull = b.filter(x => x.kind === 'pull'); expect(pull).toHaveLength(1); expect(['LG', 'RG']).toContain(pull[0].blocker);
  expect(b.filter(x => x.target === pull[0].target)).toHaveLength(1);
});
test('iso: the fullback leads on a linebacker that no lineman takes', () => { const b = rules('iso', 1.8), fb = b.find(x => x.blocker === 'FB')!; expect(fb.kind).toBe('lead'); expect(b.filter(x => x.target === fb.target)).toHaveLength(1); });
test('duo makes at least two double teams against a four-man line', () => { expect(rules('duo', 0.5).filter(x => x.kind === 'double').length).toBeGreaterThanOrEqual(4); });
test('sneak: every lineman fires straight ahead', () => { for (const x of rules('sneak', 0.3).filter(x => ['LT', 'LG', 'C', 'RG', 'RT'].includes(x.blocker))) { expect(x.dir![0]).toBeGreaterThanOrEqual(0.9); expect(Math.abs(x.dir![1])).toBeLessThanOrEqual(0.2); } });
```

Behaviour, in `carrier.test.ts`, 30 seeds each. `RUNS` is a test library: `CORE_LIBRARY` plus one play per new scheme on `i-21` / `gun-11-2x2`.

```ts
test('toss: the carrier gets the ball at least 3 yd outside the QB in 90%', () => { expect(share(30, s => { const r = runOn(RUNS, 'toss-i', 'c3-sky', s); return Math.abs(meshY(r) - qbY(r)) >= 3; })).toBeGreaterThanOrEqual(0.9); });
test('draw: linemen set back first and the handoff comes at 0.8 s or later', () => { for (let s = 1; s <= 10; s++) { const r = runOn(RUNS, 'draw-gun', 'c3-sky', s); expect(olMeanX(r, 0.5)).toBeLessThanOrEqual(olMeanX(r, 0) + 0.1); expect(handoffT(r)).toBeGreaterThanOrEqual(0.8); } });
test('sneak: the QB carries and the median gain vs a base front is at least half a yard', () => { const g = range(30).map(s => runOn(RUNS, 'sneak-i', 'c3-sky', s, { down: 3, distance: 1 })); expect(g.every(r => carrierSlot(r) === 'QB')).toBe(true); expect(median(g.map(r => r.outcome.yards))).toBeGreaterThanOrEqual(0.5); });
test('dive and qbDraw give the ball to FB and QB', () => { expect(carrierSlot(runOn(RUNS, 'dive-i', 'c3-sky', 1))).toBe('FB'); expect(carrierSlot(runOn(RUNS, 'qbdraw-gun', 'c3-sky', 1))).toBe('QB'); });
```

`share`, `meshY`, `qbY`, `olMeanX`, `handoffT`, `carrierSlot` and `median` are testkit helpers that read `PlayResult.frames` and `events`. Add them in this task.

- [ ] **Step 2: Run them and confirm they fail.** Run `npx vitest run packages/sim/src/blocking.test.ts packages/sim/src/carrier.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the schemes. `qbHandoff` / `rbToMesh` generalize to any carrier slot. For a QB carrier, the QB uses the `carrier` brain from the snap (sneak) or from the keep time (qbDraw). Plan B's deferred minor "RB-only carrier" is resolved here.
- [ ] **Step 4: Run the tests.** Run the same files, then `npm test`. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(sim): duo, counter, trap, iso, toss, draw, sneak, QB draw and dive"`

---

### Task 6: Screens

**Files:**
- Create: `packages/sim/src/brains/screen.ts`
- Modify: `schema.ts`, `brains/qb.ts`, `setup.ts`, `rules/protection.ts`
- Test: `packages/sim/src/screen.test.ts`

**Interfaces:**
- Produces: `OffensePlay.screen?: { target: string; kind: 'rb'|'wr'|'te'; release: number }`.

Behaviour:
- Linemen pass-set until `release` seconds (default rb/te 0.9, wr 0). Then they become run blockers on assigned second-level defenders and DBs in front of the catch area: nearest unblocked defender, `stalk` kind.
- The QB ignores the progression. He throws to the target when the target has settled (route waypoint reached), or at `release + 0.35` s.
- If a defender is within 1.5 yd of the target at the throw decision, he throws it away (rb/te screens) or throws anyway (wr screens).
- Others run their routes as clear-outs.

- [ ] **Step 1: Write the failing tests.** 30 seeds vs `c3-sky` and `c1-man`. `SCREENS` = `CORE_LIBRARY` + `rbscreen-gun` (RB `swing`-style screen path, release 0.9), `bubble-trips` (H `bubble`), `tunnel-2x2` (Z `tunnel`).

```ts
test('screens are thrown to the target in at least 85% vs Cover 3', () => { for (const id of ['rbscreen-gun', 'bubble-trips', 'tunnel-2x2']) expect(share(30, s => targetOf(runOn(SCREENS, id, 'c3-sky', s)) === SCREENS.offense.find(p => p.id === id)!.screen!.target), id).toBeGreaterThanOrEqual(0.85); });
test('screen catches happen within 2 yd of the line in 85% of completions', () => { const c = completions(SCREENS, 'rbscreen-gun', 'c3-sky', 30); expect(c.filter(r => catchX(r) <= 2).length / c.length).toBeGreaterThanOrEqual(0.85); });
test('on an RB screen at least two linemen are in front of the catch within 0.8 s in 60%', () => { const c = completions(SCREENS, 'rbscreen-gun', 'c3-sky', 30); expect(c.filter(r => olAheadOfCatch(r, 0.8) >= 2).length / c.length).toBeGreaterThanOrEqual(0.6); });
test('bubble is out by 1.0 s in 90%', () => { expect(share(30, s => throwT(runOn(SCREENS, 'bubble-trips', 'c1-man', s)) <= 1.0)).toBeGreaterThanOrEqual(0.9); });
```

- [ ] **Step 2: Run them and confirm they fail.** Run `npx vitest run packages/sim/src/screen.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `screenBlock`, the target behaviour and the QB screen branch. Wire them in `setup.ts` when `play.screen` is set.
- [ ] **Step 4: Run the tests.** Run the same file, then `npm test`. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(sim): running back, bubble, tunnel and tight end screens"`

---

### Task 7: Play-action and bootlegs

**Files:**
- Modify: `schema.ts`, `brains/qb.ts`, `brains/carrier.ts`, `brains/coverage.ts`, `setup.ts`, `rules/protection.ts`
- Test: `packages/sim/src/playaction.test.ts`

**Interfaces:**
- Produces: `OffensePlay.playAction?: { fake: RunConcept; boot?: boolean }`.

Behaviour:
- **QB:** carries out a mesh fake with the RB for 0.55 s (gun) or 0.7 s (under center). He then sets, or on a boot rolls to the side opposite the fake's aim. The boot uses the throw-on-run rating, and its reads start when he reaches |y − ball| ≥ 5.
- **RB:** runs the fake path for 1.2 s, then blocks the nearest free rusher or runs his assigned route.
- **OL:** plain protection, except on a boot, where they block the fake's run scheme for 0.8 s and then pass-block. The backside end is left for the QB to outrun.
- **Second-level defenders** (roles LB, S at depth ≤ 9 yd), zone or man:
  - At the snap, one `runRead` check: the defender's `playRecognition` vs a fake quality of the QB's and RB's mean `awareness`.
  - A failure means the defender steps downhill toward the fake's aim point for `0.35 + 0.25×margin` s before playing his assignment.
  - Logged as a check of kind `read`.

- [ ] **Step 1: Write the failing tests.** `PA` = `CORE_LIBRARY` + `pa-curlflat-sb` (curl-flat with `playAction: { fake: 'outsideZone' }`) + `boot-sb` (`boot: true`, flood routes). 40 seeds vs `c3-sky`.

```ts
test('play-action pulls second-level defenders toward the line', () => { expect(meanLbX(PA, 'curlflat-sb', 1.0) - meanLbX(PA, 'pa-curlflat-sb', 1.0)).toBeGreaterThanOrEqual(0.8); });
test('the fake costs time: first throw comes 0.4 s later on average', () => { expect(meanThrowT(PA, 'pa-curlflat-sb') - meanThrowT(PA, 'curlflat-sb')).toBeGreaterThanOrEqual(0.4); });
test('boot: the QB throws from 5+ yd outside the ball, away from the fake, in 80%', () => { expect(share(40, s => bootSideOk(runOn(PA, 'boot-sb', 'c3-sky', s)))).toBeGreaterThanOrEqual(0.8); });
test('linebackers who recognize plays bite less', () => {
  const sharp = (t: Team) => ({ ...t, players: t.players.map(p => p.position === 'LB' ? { ...p, ratings: { ...p.ratings, playRecognition: Math.min(99, p.ratings.playRecognition + 20) } } : p) });
  expect(meanLbX(PA, 'pa-curlflat-sb', 1.0, sharp)).toBeGreaterThan(meanLbX(PA, 'pa-curlflat-sb', 1.0));
});
```

`meanLbX(lib, play, t, tweak?)` is the mean x of LB-role defenders at time `t` over 40 seeds. `tweak` applies to the defense. Add it and `meanThrowT` / `bootSideOk` to testkit. Ruling: `runOn.tweak` applies to the team on the side the helper names. Default is offense; `meanLbX` passes a defense tweak.

- [ ] **Step 2: Run them and confirm they fail.** Run `npx vitest run packages/sim/src/playaction.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests.** Run the same file, then `npm test`. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(sim): play-action fakes and bootlegs"`

---

### Task 8: Situations and the offensive library

**Files:**
- Create: `playbook/situations.ts`, `playbook/library/formations.ts`, `playbook/library/pass.ts`, `playbook/library/run.ts`, `playbook/library/build.ts`, `playbook/library/index.ts`
- Modify: `schema.ts` (OffensePlay metadata), `index.ts`
- Test: `packages/sim/src/playbook/library.test.ts`

**Interfaces:**
- Consumes: everything from Tasks 1–7.
- Produces:
  - `OffensePlay` gains:
    - `conceptId: string`
    - `family: 'quick'|'dropback'|'vertical'|'max'|'redZone'|'playAction'|'screen'|'run'|'shortYardage'`
    - `personnel: Personnel`
    - `beats: ('man'|'zone'|'blitz'|'c2'|'c3'|'c4'|'press'|'lightBox'|'heavyBox')[]`
    - `fits: OffSituation[]`
  - `OFF_SITUATIONS = ['firstDown','secondLong','secondShort','thirdLong','thirdMedium','thirdShort','redZone','goalLine','backedUp','twoMinute'] as const`.
  - `offenseFits(play: OffensePlay, f: Formation): OffSituation[]`.
  - `situationOf(s: { down: number; distance: number; losX: number; twoMinute?: boolean }): { primary: OffSituation; zone: 'redZone'|'goalLine'|'backedUp'|null; twoMinute: boolean; def: DefSituation }`.
    - Primary: down 1 → firstDown; 2nd & ≥7 → secondLong; otherwise 2nd → secondShort; 3rd/4th & ≥7 → thirdLong; & 3–6 → thirdMedium; & ≤2 → thirdShort.
    - Zone: losX ≥ 95 → goalLine; ≥ 80 → redZone; ≤ 5 → backedUp.
  - `resolveRoles(f: Formation): Partial<Record<Role, string>>`, with `type Role = 'S1'|'S2'|'S3'|'W1'|'W2'|'B'|'B2'|'TE'|'TE2'`.
    - Strong side = +y.
    - S1 is the widest strong receiver, and so on. W likewise.
    - B = RB, or the FB when there is no RB.
    - B2 = FB when there is also an RB.
    - TE / TE2 = the TEs nearest the ball.
  - `LIBRARY: Library` (offense now; defense added in Task 9).

Concept data, written once by role:

```ts
interface PassConcept { id: string; name: string; family: OffensePlay['family']; routes: Partial<Record<Role, { route: RouteName; depth?: number }>>;
  reads: Role[]; dropSteps: 0 | 3 | 5; protection?: 'slide' | 'man' | 'max'; tags: OffensePlay['tags']; beats: OffensePlay['beats'];
  needs: { strong?: number; weak?: number; back?: boolean; te?: number; fb?: boolean; under?: boolean; families?: FormationFamily[] };
  playAction?: OffensePlay['playAction']; screen?: { role: Role; kind: 'rb' | 'wr' | 'te'; release?: number }; maxForms?: number }
interface RunConceptDef { id: string; name: string; family: 'run' | 'shortYardage'; scheme: RunConcept; side: 'strong' | 'weak' | 'middle'; carrier: 'RB' | 'FB' | 'QB';
  needs: PassConcept['needs']; beats: OffensePlay['beats']; maxForms?: number }
```

**Content targets** (names are examples; the builder writes the rest, original and generic):

| Group | Count | Examples |
|---|---|---|
| Formations | 33–37 | Shotgun Doubles, Trips Right, Trips TE, Bunch Right, Empty 3x2, Empty 4x1, Spread 10, Pistol Ace, Pistol Twins, Singleback Ace, Singleback Twins, Two TE Wing, Ace Tight, Jumbo 13, I Pro, I Twins, Offset I Strong/Weak, Split Backs, Heavy 22, Goal Line 23, Gun Two TE, Gun Wing, Stack |
| Quick pass | 16–20 | All Slants, Slant-Flat, Stick, Snag, Spacing, Hitch-Seam, Speed Out, Fade-Out, Double Hitch |
| Dropback | 20–24 | Dagger, Mesh, Curl-Flat, Smash, Flood, Levels, Drive, Shallow Cross, Tight End Cross, Sail, Spot, Dig-Post |
| Vertical | 10–13 | Four Verticals, Post-Wheel, Double Post, Sluggo-Seam, Post-Corner, Go-Hitch |
| Max protect | 5–7 | Max Post, Double Go Max, Max Dig |
| Red zone pass | 8–11 | Fade, Slant-Fade, Corner-Flat, Red Zone Snag, Pick Mesh |
| Play-action | 12–15 | PA Boot Flood, Naked Boot, PA Post-Dig, PA Shot, PA Crossers, PA Leak |
| Screens | 10–12 | RB Screen strong/weak, Middle Screen, Bubble, Tunnel, Jailbreak, TE Screen, Swing Screen |
| Run | 27–33 | Inside Zone s/w, Outside Zone s/w, Duo, Power s/w, Counter s/w, Trap, Iso s/w, Toss s/w, Draw, QB Draw, Stretch |
| Short yardage | 8–12 | QB Sneak, QB Wedge, FB Dive, Goal-Line Iso, Goal-Line Power, Goal-Line Toss, Lead Strong |

**Build:**
- For each concept, list the formations meeting `needs`.
- Order them by `needs.families` order, then formation id.
- Keep the first `maxForms` (default 4; runs 5; short-yardage 3).
- Resolve roles to slots:
  - Drop a pair if two roles resolve to one slot.
  - Drop it if a read role is missing.
  - An eligible player with no route blocks.
- Create `id = ${formation.id}/${concept.id}` and `name = ${formation.name}, ${concept.name}`.
- Tune `maxForms` per concept until the totals land in the bands.

**Fit rules** (`offenseFits`):

| Situation | Fits when |
|---|---|
| firstDown | any family except shortYardage and redZone |
| secondLong | any pass except redZone; runs with scheme in {insideZone, outsideZone, counter, toss, draw, qbDraw, duo} |
| secondShort | runs; playAction; vertical |
| thirdLong | quick/dropback/vertical/max with a read route of depth ≥ 8; screens; draw |
| thirdMedium | quick/dropback with a read route of depth ≥ 4; screens |
| thirdShort | shortYardage; runs with scheme in {insideZone, duo, power, iso, sneak, dive}; quick |
| redZone | redZone; quick; dropback without `deep` tag; runs; playAction |
| goalLine | shortYardage; redZone; runs with heavy personnel (21, 22, 23, 13); playAction with boot |
| backedUp | runs except toss and counter; quick; playAction from under center |
| twoMinute | quick/dropback/vertical/screen/max in personnel 10, 11, 01, 00 |

- [ ] **Step 1: Write the failing tests** in `library.test.ts`.

```ts
const O = LIBRARY.offense, F = LIBRARY.formations, conceptsOf = (fam: string[]) => new Set(O.filter(p => fam.includes(p.family)).map(p => p.conceptId)).size;
test('library size: 420–480 offensive plays from 33+ formations', () => { expect(O.length).toBeGreaterThanOrEqual(420); expect(O.length).toBeLessThanOrEqual(480); expect(new Set(O.map(p => p.formationId)).size).toBeGreaterThanOrEqual(33); });
test('concept counts match the spec mix', () => {
  expect(conceptsOf(['quick', 'dropback', 'vertical', 'max', 'redZone'])).toBeGreaterThanOrEqual(62); expect(conceptsOf(['quick', 'dropback', 'vertical', 'max', 'redZone'])).toBeLessThanOrEqual(78);
  expect(conceptsOf(['run'])).toBeGreaterThanOrEqual(27); expect(conceptsOf(['playAction', 'screen'])).toBeGreaterThanOrEqual(22); expect(conceptsOf(['shortYardage'])).toBeGreaterThanOrEqual(8);
});
test('the library validates', () => { expect(validateLibrary(LIBRARY)).toEqual([]); });
test('ids are unique and names read "<formation>, <concept>"', () => { expect(new Set(O.map(p => p.id)).size).toBe(O.length); for (const p of O) expect(p.name).toMatch(/^.+, .+$/); });
test('no formation is used by fewer than 5 plays', () => { for (const f of F) expect(O.filter(p => p.formationId === f.id).length, f.id).toBeGreaterThanOrEqual(5); });
test('every play fits a situation and every situation has 25+ plays', () => { for (const p of O) expect(p.fits.length, p.id).toBeGreaterThan(0); for (const s of OFF_SITUATIONS) expect(O.filter(p => p.fits.includes(s)).length, s).toBeGreaterThanOrEqual(25); });
test('formations stay in bounds and apart on both hashes, flipped or not', () => {      // Review Focus 1
  for (const f0 of F) for (const flip of [false, true]) for (const losY of [-3.08, 0, 3.08]) {
    const al = alignOffense(flip ? mirrorFormation(f0) : f0, losY);
    for (const a of al) expect(Math.abs(a.y), f0.id).toBeLessThanOrEqual(25.5);
    for (let i = 0; i < al.length; i++) for (let j = i + 1; j < al.length; j++) { const pair = [al[i].slot, al[j].slot].sort().join(); if (pair === 'C,QB') continue;
      expect(Math.hypot(al[i].x - al[j].x, al[i].y - al[j].y), `${f0.id} ${pair} ${losY} ${flip}`).toBeGreaterThanOrEqual(0.9); }
  }
});
test('roles resolve on trips right', () => { const r = resolveRoles(F.find(f => f.family === 'trips' && f.personnel === '11')!); expect(r.W1).toBe('X'); expect(r.B).toBe('RB'); expect(r.S1).toBeDefined(); expect(r.S3).toBeDefined(); });
test('situationOf', () => {
  expect(situationOf({ down: 3, distance: 1, losX: 99 })).toMatchObject({ primary: 'thirdShort', zone: 'goalLine' });
  expect(situationOf({ down: 2, distance: 8, losX: 3 })).toMatchObject({ primary: 'secondLong', zone: 'backedUp' });
});
```

- [ ] **Step 2: Run them and confirm they fail.** Run `npx vitest run packages/sim/src/playbook/library.test.ts`. Expected: FAIL (`LIBRARY` missing).
- [ ] **Step 3: Implement** the data, `resolveRoles`, the builder and the fit rules. `validateLibrary` adds two checks: every `beats` and `fits` entry is known, and `personnel` matches the formation.
- [ ] **Step 4: Run the tests.** Run the same file. Expected: PASS. Then run `npm test`.
- [ ] **Step 5: Commit.** `git commit -m "feat(sim): offensive play library (~450 plays) and situation fits"`

---

### Task 9: The defensive library

**Files:**
- Create: `packages/sim/src/playbook/library/calls.ts`
- Modify: `library/build.ts`, `library/index.ts`, `situations.ts`, `schema.ts`
- Test: `packages/sim/src/playbook/library.test.ts` (extend)

**Interfaces:**
- Produces:
  - Defensive call templates `CallTemplate { id; name; shell; rush; blitzers; drop?; press?; rotate?; spy?; family; tags; stops: ('run'|'quick'|'deep'|'screen'|'shortYardage'|'playAction')[]; groups: Front['group'][] }`.
  - The composed `DefenseCall` gets `id = ${front.id}/${template.id}`, `name = ${front.name}, ${template.name}`, `frontId`, `stops`, and `fits: DefSituation[]`.
  - `DEF_SITUATIONS = ['base','passDown','shortYardage','redZone','goalLine','twoMinute'] as const`.
  - `defenseFits(call, front): DefSituation[]`.
  - `personnelAnswer(front): ('heavy'|'regular'|'light')[]`:
    - base → heavy and regular
    - nickel → regular and light
    - dime → light
    - goalLine → heavy

Content:
- About 22 coverage templates: every shell × sensible press / rotate / spy variants, 3-man drop-8, robber.
- About 25 pressures: A-gap double, nickel fire, corner fire, safety fire, 6- and 7-man zero, sim pressures with `drop`, overloads, edge stunts using 4-man with LB replacement.
- Each template lists the front groups it fits. Compose and trim with a per-template cap (default 6 fronts), ordered by front id.

Fit rules:

| Situation | Fits when |
|---|---|
| base | group base or nickel, family coverage or pressure with rush ≤ 5 |
| passDown | group nickel or dime |
| shortYardage | group base or goalLine |
| redZone | shell in {c0, c1, c2man, c4, c6, tampa2} |
| goalLine | group goalLine, or base with shell c0/c1 |
| twoMinute | shell in {c2, c3, c4, c6, tampa2} with rush ≤ 4 |

- [ ] **Step 1: Write the failing tests.**

```ts
const D = LIBRARY.defense;
test('230–270 defensive plays from 12 fronts, 22+ coverages and 25+ pressures', () => {
  expect(D.length).toBeGreaterThanOrEqual(230); expect(D.length).toBeLessThanOrEqual(270);
  expect(new Set(D.map(d => d.frontId)).size).toBeGreaterThanOrEqual(12);
  expect(new Set(D.filter(d => d.family === 'coverage').map(d => d.id.split('/')[1])).size).toBeGreaterThanOrEqual(22);
  expect(new Set(D.filter(d => d.family === 'pressure').map(d => d.id.split('/')[1])).size).toBeGreaterThanOrEqual(25);
});
test('every front is in 8+ calls, every defensive situation has 20+, every personnel answer 40+', () => {
  for (const f of LIBRARY.fronts) expect(D.filter(d => d.frontId === f.id).length, f.id).toBeGreaterThanOrEqual(8);
  for (const s of DEF_SITUATIONS) expect(D.filter(d => d.fits.includes(s)).length, s).toBeGreaterThanOrEqual(20);
  for (const a of ['heavy', 'regular', 'light'] as const) expect(D.filter(d => personnelAnswer(frontOf(LIBRARY, d)).includes(a)).length, a).toBeGreaterThanOrEqual(40);
});
test('the full library validates', () => { expect(validateLibrary(LIBRARY)).toEqual([]); });
```

- [ ] **Step 2: Run them and confirm they fail.** Run `npx vitest run packages/sim/src/playbook/library.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests.** Run the same file. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(sim): defensive play library (~250 calls)"`

---

### Task 10: Library smoke run

**Files:**
- Create: `packages/sim/src/smoke.ts`, `packages/sim/src/library.smoke.test.ts`, `packages/lab/src/commands/library-check.ts`
- Modify: `packages/lab/src/cli.ts`, `packages/sim/src/index.ts`

**Interfaces:**
- Produces:
  - `checkInvariants(r: PlayResult): string[]`. Move plan B's invariant checks from `play.test.ts` / `review.test.ts` here if present. Checks:
    - 22 actors every frame
    - finite positions
    - |y| ≤ 30
    - −15 ≤ x ≤ 115 in absolute field terms
    - per-frame speed ≤ 1.15 × the actor's vmax
    - the play ends
  - `smokeLibrary(lib, o: { offense: 'all' | 'perConcept'; defense: 'all' | 'perTemplate'; opponents: number; seed: number }, onProgress?): Promise<SmokeReport>`.
  - `SmokeReport = { runs: number; failures: { playId: string; callId: string; seed: number; error: string }[]; byFamily: Record<string, { n: number; yards: number; airYards: number; comp: number; att: number; sacks: number; timeouts: number }> }`.
  - It yields with `setImmediate` every 50 plays, like `playStats`.

- [ ] **Step 1: Write the failing test.**

```ts
let rep: SmokeReport;
test('every concept and every defensive call runs clean', async () => {
  rep = await smokeLibrary(LIBRARY, { offense: 'perConcept', defense: 'perTemplate', opponents: 2, seed: 5 });
  expect(rep.failures).toEqual([]); expect(rep.runs).toBeGreaterThan(300);
}, 600000);
test('families behave like themselves', () => {
  const b = rep.byFamily, air = (f: string) => b[f].airYards / Math.max(1, b[f].comp);
  expect(air('screen')).toBeLessThan(1.5); expect(air('vertical')).toBeGreaterThan(air('quick') + 8);
  expect(b.shortYardage.yards / b.shortYardage.n).toBeGreaterThan(-0.5);
  for (const [f, x] of Object.entries(b)) expect(x.timeouts / x.n, f).toBeLessThanOrEqual(0.02);
});
```

- [ ] **Step 2: Run it and confirm it fails.** Run `npx vitest run packages/sim/src/library.smoke.test.ts`. Expected: FAIL (`smokeLibrary` missing).
- [ ] **Step 3: Implement.**
  - `smokeLibrary` catches a thrown error per play and records it as a failure.
  - The lab command `library-check [--seed N] [--opponents 3]` runs `offense: 'all', defense: 'all'`. It prints a per-family table (n, yards/play, comp %, sack %, timeout %, failures) and exits 1 on any failure.
- [ ] **Step 4: Run the checks.** Run `npx vitest run packages/sim/src/library.smoke.test.ts`, then `npm run lab -- library-check --opponents 3`. Expected: PASS, and the lab prints its table with `failures: 0`. Fix engine faults with superpowers:systematic-debugging, never by deleting plays.
- [ ] **Step 5: Commit.** `git commit -m "feat(sim,lab): library smoke run and library-check"`

---

### Task 11: Coach tastes and playbooks

**Files:**
- Create: `packages/sim/src/books/taste.ts`, `packages/sim/src/books/playbook.ts`
- Test: `packages/sim/src/books/playbook.test.ts`

**Interfaces:**
- Consumes: `LIBRARY`, `offenseFits`, `defenseFits`, `personnelAnswer`, `Coach` (from `@fgm/people`).
- Produces:
  - `OffenseTaste { pass: number; deep: number; quick: number; playAction: number; screen: number; under: number; heavy: number; spread: number; zone: number; gap: number; motion: number; concept: Record<string, number> }`. All values are in −1…1.
  - `DefenseTaste { blitz: number; man: number; press: number; light: number; spy: number; scheme: '4-3'|'3-4'; template: Record<string, number> }`.
  - `offenseTaste(c: Coach): OffenseTaste`.
  - `defenseTaste(c: Coach): DefenseTaste`.
  - `tasteScore(play: OffensePlay | DefenseCall, taste, lib): number`.
  - `interface Playbook { side: 'offense'|'defense'; coachId: string; playIds: string[] }`.
  - `generatePlaybook(c: Coach, side, lib): Playbook`.
  - `validatePlaybook(b: Playbook, lib): string[]`.
  - `BOOK_CAP = { offense: 300, defense: 150 }`.
  - `BOOK_MIN = { offense: { perSituation: 8, goalLine: 4, personnelGroups: 3, perGroup: 10 }, defense: { perSituation: 6, perAnswer: 10 } }`.

Taste derivation:
- Preference-driven terms:
  - pass = (passRate − 0.55) × 4
  - deep from deepShots and aggression
  - quick from tempo
  - playAction from playAction
  - motion from motion
- The other terms come from `createRng(0).fork('taste:' + c.id)`: under, heavy/spread, zone/gap, screen, and each concept's affinity ~ N(0, 0.6).
- Defense: blitz from `blitz`, man from `manShare`, scheme from `defensiveFront`, the rest seeded the same way.
- Nothing here is ever shown as a label.

Generation:
- Size:
  - offense = 220 + round(0.8 × flexibility), capped at 300
  - defense = 110 + round(0.4 × flexibility), capped at 150
- Defense filters to fronts whose `scheme` is the coach's or `'any'`.
- Score every play with `tasteScore` plus seeded noise σ 0.3.
- **Coverage pass:** for each situation, personnel group and answer minimum, add the best-scoring fits until the minimum is met.
- **Fill:** add by score up to the size.

- [ ] **Step 1: Write the failing tests.**

```ts
const L = generateLeague(7, 16), OCs = L.teams.map(t => L.coaches.find(c => c.id === t.coachIds.OC)!), DCs = L.teams.map(t => L.coaches.find(c => c.id === t.coachIds.DC)!);
const books = OCs.map(c => generatePlaybook(c, 'offense', LIBRARY)), dbooks = DCs.map(c => generatePlaybook(c, 'defense', LIBRARY));
test('within caps and valid', () => { for (const b of books) { expect(b.playIds.length).toBeLessThanOrEqual(300); expect(validatePlaybook(b, LIBRARY)).toEqual([]); } for (const b of dbooks) { expect(b.playIds.length).toBeLessThanOrEqual(150); expect(validatePlaybook(b, LIBRARY)).toEqual([]); } });
test('deterministic', () => { expect(generatePlaybook(OCs[0], 'offense', LIBRARY)).toEqual(books[0]); });
test('pass share follows the coach\'s pass rate and spreads across the league', () => {
  const share = books.map(b => b.playIds.filter(id => byId(id).kind === 'pass').length / b.playIds.length);
  expect(pearson(share, OCs.map(c => c.preferences.passRate))).toBeGreaterThanOrEqual(0.6); expect(Math.max(...share) - Math.min(...share)).toBeGreaterThanOrEqual(0.12);
});
test('books visibly differ: mean pairwise overlap (Jaccard) ≤ 0.55 offense, ≤ 0.6 defense', () => { expect(meanJaccard(books)).toBeLessThanOrEqual(0.55); expect(meanJaccard(dbooks)).toBeLessThanOrEqual(0.6); });
test('a 3-4 coordinator carries no 4-3-only fronts', () => { for (const [i, c] of DCs.entries()) if (c.defensiveFront === '3-4') for (const id of dbooks[i].playIds) expect(frontOf(LIBRARY, dById(id)).scheme).not.toBe('4-3'); });
test('validatePlaybook rejects over-cap, unknown ids and gaps', () => {
  expect(validatePlaybook({ ...books[0], playIds: [...books[0].playIds, ...LIBRARY.offense.map(p => p.id)].slice(0, 301) }, LIBRARY).join()).toMatch(/cap/);
  expect(validatePlaybook({ ...books[0], playIds: ['nope'] }, LIBRARY).join()).toMatch(/unknown/);
  expect(validatePlaybook({ ...books[0], playIds: books[0].playIds.filter(id => !byId(id).fits.includes('goalLine')) }, LIBRARY).join()).toMatch(/goalLine/);
});
```

`pearson`, `meanJaccard`, `byId` and `dById` are testkit helpers.

- [ ] **Step 2: Run them and confirm they fail.** Run `npx vitest run packages/sim/src/books/playbook.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** If the distinctness thresholds fail, raise taste weights or concept noise. Do not loosen the tests without a ledgered ruling.
- [ ] **Step 4: Run the tests.** Run the same file. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(sim): coach tastes and generated playbooks"`

---

### Task 12: Roster fit, scouting and weekly game plans

**Files:**
- Create: `packages/sim/src/books/fit.ts`, `packages/sim/src/books/scout.ts`, `packages/sim/src/books/gameplan.ts`
- Test: `packages/sim/src/books/gameplan.test.ts`

**Interfaces:**
- Consumes: `Playbook`, `tasteScore`, `offenseTaste` / `defenseTaste` (Task 11).
- Produces:
  - `RosterFit { personnel: Record<Personnel, number>; qbMobility: number; olPass: number; olRun: number; fb: number }`, values in 0…1.
  - `rosterFit(team: Team): RosterFit`. Personnel fit is the mean overall of the players `offenseLineup` would pick at that group's skill slots, scaled 40→0 and 80→1.
  - `OpponentScout { offense: { passRate: number; deepRate: number; screenRate: number; personnel: Partial<Record<Personnel, number>> }; defense: { blitzRate: number; manRate: number; lightBoxRate: number } }`.
  - `scoutFromCoach(oc: Coach, dc: Coach): OpponentScout`. These are week-1 tendencies estimated from preferences.
  - `UsageSummary = Record<string, { calls: number; successes: number }>`.
  - `isSuccess(down: number, distance: number, gain: number): boolean`: 1st down ≥ 40% of distance, 2nd ≥ 60%, 3rd/4th ≥ 100%.
  - `interface GamePlan { side: 'offense'|'defense'; coachId: string; week: number; opponentId: string | null; playIds: string[]; notes: string[] }`.
  - `buildGamePlan(i: { book: Playbook; coach: Coach; team: Team; opponent: OpponentScout | null; opponentId: string | null; previous: GamePlan | null; usage: UsageSummary; week: number; lib: Library }): GamePlan`.
  - `validateGamePlan(p: GamePlan, book: Playbook, lib: Library): string[]`.
  - `PLAN_SIZE = { offense: [145, 155], defense: [70, 80] }`.
  - `PLAN_MIN = { offense: { perSituation: 5, goalLine: 3 }, defense: { perSituation: 4, perAnswer: 6 } }`.

Selection:
- RNG: `createRng(0).fork(\`plan:${coachId}:${week}:${opponentId}\`)`.
- **Carry-forward.** Keep `round(size × (0.15 + 0.6 × (1 − flexibility/100)))` plays from `previous`. Take them by previous usage success, unused plays last.
- **Scores** for the rest: taste + roster fit for the play's personnel + matchup + results.
  - Matchup: each `beats` / `stops` tag times the scout's matching rate. Example: `man` × manRate; `heavyBox` uses 1 − lightBoxRate.
  - The perceived scout is the true scout plus N(0, σ) per field, with σ = 0.25 × (1 − (adjustments + playcalling)/200).
  - Results: (success rate − 0.45) × min(1, calls/6).
- **Coverage pass, then fill,** as in generation, to a seeded size inside `PLAN_SIZE`.
- **Notes:** up to 3 short plain sentences naming the biggest matchup shifts. Example: "More man-beaters: they played man on 61% of snaps." No labels.

- [ ] **Step 1: Write the failing tests.**

```ts
test('size, subset and validity — including week 1 with no history', () => {       // Review Focus 4
  for (const [i, t] of L.teams.entries()) { const p = plan(i, { opponent: null, previous: null, usage: {} });
    expect(p.playIds.length).toBeGreaterThanOrEqual(145); expect(p.playIds.length).toBeLessThanOrEqual(155);
    expect(p.playIds.every(id => books[i].playIds.includes(id))).toBe(true); expect(validateGamePlan(p, books[i], LIBRARY)).toEqual([]); }
});
test('a man-heavy opponent draws more man-beaters than a zone-heavy one', () => {
  const n = (manRate: number) => mean(range(8).map(w => plan(0, { week: w + 1, opponent: scout({ manRate }) }).playIds.filter(id => byId(id).beats.includes('man')).length));
  expect(n(0.8) - n(0.1)).toBeGreaterThanOrEqual(5);
});
test('stubborn coaches carry more of last week forward than flexible ones', () => {
  const kept = (flex: number) => { const c = withFlex(OCs[0], flex), prev = plan(0, { coach: c, week: 1 }), next = plan(0, { coach: c, week: 2, previous: prev, opponent: scout({ manRate: 0.7 }) });
    return next.playIds.filter(id => prev.playIds.includes(id)).length / next.playIds.length; };
  expect(kept(10) - kept(90)).toBeGreaterThanOrEqual(0.2);
});
test('weak tight ends shrink two-TE packages', () => {
  const heavyShare = (t: Team) => { const p = plan(0, { team: t }); return p.playIds.filter(id => ['12', '13', '22', '23'].includes(byId(id).personnel)).length / p.playIds.length; };
  expect(heavyShare(L.teams[0])).toBeGreaterThan(heavyShare(withWeakTEs(L.teams[0])));
});
test('failed plays fall out of the plan more often than successful ones', () => {
  const prev = plan(0, { week: 1 }), bad = prev.playIds.slice(0, 20), good = prev.playIds.slice(20, 40);
  const usage = Object.fromEntries([...bad.map(id => [id, { calls: 6, successes: 0 }]), ...good.map(id => [id, { calls: 6, successes: 5 }])]);
  const next = plan(0, { week: 2, previous: prev, usage });
  expect(good.filter(id => next.playIds.includes(id)).length).toBeGreaterThan(bad.filter(id => next.playIds.includes(id)).length);
});
test('isSuccess', () => { expect(isSuccess(1, 10, 4)).toBe(true); expect(isSuccess(2, 10, 5)).toBe(false); expect(isSuccess(3, 2, 2)).toBe(true); });
```

`plan(i, overrides)` is a local helper calling `buildGamePlan` with team `i`'s OC and book. `scout`, `withFlex` and `withWeakTEs` are testkit helpers.

- [ ] **Step 2: Run them and confirm they fail.** Run `npx vitest run packages/sim/src/books/gameplan.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests.** Run the same file. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(sim): roster fit, scouting and weekly game plans"`

---

### Task 13: Weekly and offseason playbook changes

**Files:**
- Create: `packages/sim/src/books/changes.ts`
- Test: `packages/sim/src/books/changes.test.ts`

**Interfaces:**
- Consumes: `Playbook`, `validatePlaybook`, `tasteScore`, `rosterFit`, `UsageSummary`.
- Produces:
  - `interface PlaybookChange { coachId: string; phase: 'offseason'|'inSeason'; season: number; week: number | null; added: string[]; dropped: string[]; reasons: string[] }`.
  - `weeklyPlaybookUpdate(i: { book: Playbook; coach: Coach; team: Team; usage: UsageSummary; lib: Library; season: number; week: number }): { book: Playbook; change: PlaybookChange | null }`.
  - `offseasonRebuild(i: { book: Playbook; coach: Coach; team: Team; usage: UsageSummary; lib: Library; season: number }): { book: Playbook; change: PlaybookChange }`.

Rules:
- **Weekly budget:** `round(5 × flexibility/100)` changes, minimum 0.
- **Drop candidates:** ≥ 4 calls and perceived success rate < 0.30. Perception is the true rate plus N(0, 0.15 × (1 − adjustments/100)).
- **Add candidates:** the top library plays by taste + roster fit that aren't in the book.
- A change that would break `validatePlaybook` is skipped.
- `added + dropped ≤ 5`.
- **Offseason:** replace up to `floor(size/2) × (0.3 + 0.7 × flexibility/100)` of the lowest taste+fit+results plays with better-fitting library plays. Cap and validity hold.
- **Reasons:** one plain sentence per added or dropped play. Examples:
  - "Dropped Shotgun Trips Right, Dagger: 1 success in 7 calls."
  - "Added Ace Tight, Duo: suits the line's run blocking."
- `null` when nothing changed.

- [ ] **Step 1: Write the failing tests.**

```ts
test('in season: at most 5 changes a week, book stays valid and under the cap', () => {
  let book = books[0];
  for (let w = 1; w <= 10; w++) { const r = weeklyPlaybookUpdate({ book, coach: withFlex(OCs[0], 100), team: L.teams[0], usage: poorUsage(book, w), lib: LIBRARY, season: 1, week: w });
    if (r.change) { expect(r.change.added.length + r.change.dropped.length).toBeLessThanOrEqual(5); expect(r.change.reasons.length).toBe(r.change.added.length + r.change.dropped.length); }
    expect(validatePlaybook(r.book, LIBRARY)).toEqual([]); book = r.book; }
});
test('stubborn coordinators change less over a season than flexible ones', () => { expect(totalChanges(10)).toBeLessThan(totalChanges(90)); });
test('offseason replaces at most half the book and stays valid', () => {
  const r = offseasonRebuild({ book: books[0], coach: withFlex(OCs[0], 100), team: L.teams[0], usage: {}, lib: LIBRARY, season: 2 });
  expect(r.change.dropped.length).toBeLessThanOrEqual(Math.floor(books[0].playIds.length / 2));
  expect(r.book.playIds.length).toBeLessThanOrEqual(300); expect(validatePlaybook(r.book, LIBRARY)).toEqual([]);
});
test('a plain dropped play gets a reason naming it', () => { const r = weeklyPlaybookUpdate({ book: books[0], coach: withFlex(OCs[0], 100), team: L.teams[0], usage: poorUsage(books[0], 1), lib: LIBRARY, season: 1, week: 1 });
  expect(r.change!.reasons.some(s => s.startsWith('Dropped ') && s.includes(byId(r.change!.dropped[0]).name))).toBe(true); });
```

`poorUsage(book, seed)` gives 15 seeded plays 6 calls and ≤ 1 success. `totalChanges(flex)` sums 10 weekly updates.

- [ ] **Step 2: Run them and confirm they fail.** Run `npx vitest run packages/sim/src/books/changes.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests.** Run the same file. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(sim): weekly and offseason playbook changes with reasons"`

---

### Task 14: Calling from the game plan and the scrimmage

**Files:**
- Create: `packages/sim/src/books/call.ts`
- Modify: `calls.ts` (rename the plan B callers to `callCoreOffense` / `callCoreDefense`; update `stats.ts` and `bands.test.ts` imports only), `scrimmage.ts`, `play.ts` (personnel for the defense), `constants.ts`, `index.ts`
- Test: `packages/sim/src/books/call.test.ts`, `packages/sim/src/scrimmage.test.ts` (extend)

**Interfaces:**
- Consumes: `GamePlan`, `situationOf`, `offenseTaste` / `tasteScore`, `personnelAnswer`.
- Produces:
  - `callOffensePlan(rng: Rng, coach: Coach, plan: GamePlan, s: ReturnType<typeof situationOf>, lib: Library, losY: number): { play: OffensePlay; flip: boolean }`.
  - `callDefensePlan(rng: Rng, coach: Coach, plan: GamePlan, s: ReturnType<typeof situationOf>, personnel: Personnel, lib: Library): DefenseCall`.
  - `ScrimmageOptions.plans?: Record<'home'|'away', { offense: GamePlan; defense: GamePlan }>`.
  - `ENGINE_VERSION = 'c1'`.

Calling:
- **Run or pass:** keep plan B's down-and-distance adjustments to `passRate`. Add zone adjustments: goalLine −0.15, backedUp −0.1.
- **Candidates:** plan plays of that kind fitting `primary` and `zone`. Fallback order:
  1. primary only
  2. zone only
  3. `firstDown`
  4. any plan play of that kind
  5. any plan play
- **Choice:** weight by `exp(tasteScore)` and pick.
- **Flip:** keep plan B's flip rule.
- **Defense:** candidates fit `s.def` and the answer for the offense's personnel:
  - heavy: 13, 21, 22, 23
  - regular: 11, 12
  - light: 10, 01, 00
  - Fall back the same way.
  - Weight by taste. Blitz and man rates follow coach preferences as in plan B.
- **Scrimmage:** with no `plans`, builds each team's books (`generatePlaybook`) and week-1 plans with `scoutFromCoach` of the opponent. Default library is `LIBRARY`. The offense calls first, then the defense sees its personnel. Plans never change inside `simulateScrimmage`.

- [ ] **Step 1: Write the failing tests.** In a `beforeAll`, build `plans[i] = { offense, defense }`: week-1 game plans for every team, from their generated books. `P` is `{ home: plans[0], away: plans[1] }`. `passShare(down, distance)` and `groupShare(personnelList, frontGroups)` are local helpers, each over 2,000 seeded calls.

```ts
test('every situation returns a play from the plan, for every team', () => {        // Review Focus 5
  for (const [i] of L.teams.entries()) for (const down of [1, 2, 3, 4]) for (const distance of [1, 5, 10]) for (const losX of [2, 50, 85, 99]) {
    const s = situationOf({ down, distance: Math.min(distance, 100 - losX), losX }), r = callOffensePlan(createRng(i + down), OCs[i], plans[i].offense, s, LIBRARY, 0);
    expect(plans[i].offense.playIds).toContain(r.play.id);
    expect(plans[i].defense.playIds).toContain(callDefensePlan(createRng(i), DCs[i], plans[i].defense, s, r.play.personnel, LIBRARY).id);
  }
});
test('3rd and 10 passes far more than 1st and 10', () => { expect(passShare(3, 10) - passShare(1, 10)).toBeGreaterThanOrEqual(0.2); });
test('defense matches personnel: light vs 10/00, heavy vs 22/23 in 80%', () => {
  expect(groupShare(['10', '00'], ['nickel', 'dime'])).toBeGreaterThanOrEqual(0.8); expect(groupShare(['22', '23'], ['base', 'goalLine'])).toBeGreaterThanOrEqual(0.8);
});
```

In `scrimmage.test.ts`:

```ts
test('scrimmage only calls game-plan plays', () => {
  const rec = simulateScrimmage({ league: L, homeId: L.teams[0].id, awayId: L.teams[1].id, seed: 3, drivesEach: 4, plans: P });
  for (const p of rec.plays.filter(p => p.kind !== 'abstractPunt')) { const side = p.offense, other = side === 'home' ? 'away' : 'home';
    expect(P[side].offense.playIds).toContain(p.offenseCall.id); expect(P[other].defense.playIds).toContain(p.defenseCall.id); }
});
test('two coordinators call visibly different games', () => {
  const rec = simulateScrimmage({ league: L, homeId: L.teams[0].id, awayId: L.teams[1].id, seed: 4, drivesEach: 10 });
  const concepts = (side: string) => new Set(rec.plays.filter(p => p.offense === side && p.kind !== 'abstractPunt').map(p => p.offenseCall.id.split('/')[1]));
  expect(jaccard(concepts('home'), concepts('away'))).toBeLessThanOrEqual(0.5);
});
test('same seed, same recording', () => { const a = simulateScrimmage(opts), b = simulateScrimmage(opts); expect(JSON.stringify(a)).toBe(JSON.stringify(b)); expect(a.engineVersion).toBe('c1'); });
```

- [ ] **Step 2: Run them and confirm they fail.** Run `npx vitest run packages/sim/src/books/call.test.ts packages/sim/src/scrimmage.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Update existing scrimmage tests that assumed `CORE_LIBRARY` play ids. Keep their intent.
- [ ] **Step 4: Run everything.** Run `npm test` and `npm run typecheck`. Expected: all green, typecheck clean, bands unchanged.
- [ ] **Step 5: Commit.** `git commit -m "feat(sim): call plays from weekly game plans in the scrimmage"`

---

### Task 15: Lab views of playbooks and a watchable scrimmage

**Files:**
- Create: `packages/lab/src/commands/playbook.ts`
- Modify: `packages/lab/src/cli.ts`, `packages/lab/src/report.ts`
- Test: `packages/lab/src/playbook.test.ts`

**Interfaces:**
- Consumes: Tasks 11–14.
- Produces:
  - `playbookReport(league: League, teamId: string, vsId?: string): string`. It covers each coordinator's book and a game plan vs the opponent:
    - size
    - run/pass/screen/PA shares
    - personnel mix
    - gun/under/pistol shares
    - top 8 concepts by count
    - situation coverage counts
    - defense: front-group mix, blitz %, man %
    - the plan's notes
  - `compareReport(league: League): { rows: { team: string; oc: string; size: number; pass: number; pa: number; screen: number; gun: number; p11: number; p12: number; p21: number; nearest: number }[]; text: string }`. `nearest` is the highest Jaccard to any other OC's book.
  - CLI:
    - `npm run lab -- playbook --seed 7 --team <ABBR> [--vs <ABBR>]`
    - `npm run lab -- playbooks --seed 7`

- [ ] **Step 1: Write the failing test.**

```ts
test('compare report has one row per team and no scheme labels', () => {
  const L = generateLeague(7, 16), r = compareReport(L); expect(r.rows).toHaveLength(16);
  for (const row of r.rows) { expect(row.size).toBeLessThanOrEqual(300); expect(row.nearest).toBeLessThan(1); }
  expect(r.text).not.toMatch(/air raid|west coast|smashmouth|run and shoot|archetype|genius|guru/i);
});
test('playbook report names sizes and the game-plan notes', () => { const L = generateLeague(7, 16); const t = playbookReport(L, L.teams[0].id, L.teams[1].id); expect(t).toMatch(/Playbook: \d+ plays/); expect(t).toMatch(/Game plan: \d+ plays/); });
```

- [ ] **Step 2: Run it and confirm it fails.** Run `npx vitest run packages/lab/src/playbook.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Verify, including in the browser.**
  - Run `npx vitest run packages/lab/src/playbook.test.ts` and `npm run lab -- playbooks --seed 7`. Expected: PASS, and 16 readable rows.
  - Run `npm run lab -- scrimmage --seed 7 --drives 6`, then `npm run viewer`.
  - With Playwright, load the viewer, step through 10 plays, and confirm:
    - call names show formation and concept (for example "Shotgun Trips Right, Dagger vs Nickel 4-2-5, Cover 3")
    - no console errors
    - a screen, a play-action and a short-yardage play each render sensibly
  - Save a screenshot to the scratchpad.
- [ ] **Step 5: Commit.** `git commit -m "feat(lab): playbook and league playbook comparison reports"`
