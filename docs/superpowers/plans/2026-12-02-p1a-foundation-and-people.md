# Project 1, Plan A: Foundation and People — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A TypeScript workspace that generates a complete, reproducible 16- or 32-team league: 53-player rosters, four-person coaching staffs with an unemployed coach pool, traits, ratings, and depth charts, viewable as a command-line report.

**Architecture:** npm-workspace monorepo. `@fgm/core` holds the seeded random generator and shared football types; `@fgm/people` holds data catalogs (ratings, positions, traits, names, teams) and the generators; `@fgm/lab` is a command-line tool that prints a league report or writes it as JSON. All generation is pure and seed-driven, with no `Math.random`, no clock, and no I/O outside `lab`.

**Tech Stack:** Node ≥ 22 (installed: 26), TypeScript 5 (strict), Vitest, tsx.

**Spec:** `docs/superpowers/specs/2026-12-01-people-and-game-sim-design.md`. Sections 6, 7, 8 and 14 apply. This is plan A of five for project 1. B: play engine core and viewer. C: play library and playbooks. D: full game, rules and coach decisions. E: calibration.

## Global Constraints

- Ratings are integers from 1 to 99. Morale ranges from 0 to 100, with 50 neutral.
- Every player has every rating; off-position ratings are generated low.
- Men and women are both in the league. Gender has no effect on ratings.
- Traits change performance only in matching situations. A trait adjustment is 2–6 points. The combined trait effect on one person in one check is capped at ±8. Each player has 0–4 traits, independent of overall rating.
- Content is grounded football. Nothing silly or magical. No coach labels or archetypes anywhere in data or output.
- Coaches: each has at least one rating ≥ 80. Development is per position and per side. Strong offensive development usually accompanies weak defensive development, with about 5% exceptions.
- Coach pool guarantee: for every rated area, at least 3 employed coaches and 1 unemployed coach at ≥ 80. This applies at 16 and 32 teams.
- Rosters have 53 players and must meet these minimums: QB 2, RB+FB 2, WR 4, TE 2, OT 3, OG 3, C 2, EDGE 4, IDL 3, LB 4, CB 4, S 3, K 1, P 1, LS 1.
- League size is 16 or 32 teams.
- The same seed gives an identical league. Packages other than `lab` must not use `Math.random`, `Date`, or I/O.
- Team identities are fictional. City names may be real, but nicknames must not match any NFL nickname.

## Review Focus

1. **32 teams:** a person who picks 32 teams expects every roster, pool guarantee and color rule to hold just as at 16. Tasks 5, 6 and 7 test both sizes.
2. **Reproducibility:** someone who rebuilds a league from a seed expects the same JSON, byte for byte. Task 7 compares two runs.
3. **Duplicate people:** two players with the same full name on one team, or colliding IDs, would confuse every later screen. Task 4 tests team-level name uniqueness and global ID uniqueness.
4. **Unreadable teams:** two teams with near-identical colors, or position text that can't be read on a team color, breaks the circle viewer. Task 6 tests contrast and distinctness.
5. **Scheme tailoring:** a 3-4 coach may get extra linebackers, but tailoring must never push a position below its minimum. Task 6 tests minimums across 200 seeds.

---

## File Structure

```
package.json                    workspaces, scripts: test, typecheck, lab
tsconfig.base.json              strict, ES2022, NodeNext
vitest.config.ts
packages/core/src/rng.ts        createRng (seeded PRNG, forkable)
packages/core/src/football.ts   Position, RatingKey, Ratings, positions lists
packages/core/src/index.ts
packages/people/src/data/ratings.ts      position profiles (mean/sd per rating)
packages/people/src/data/overall.ts      position overall weights
packages/people/src/data/traits.ts       trait catalog
packages/people/src/data/names.ts        first names (both genders), last names
packages/people/src/data/teams.ts        cities, nicknames, NFL nickname blocklist, palette
packages/people/src/types.ts             Player, Coach, Team, League, DepthChart
packages/people/src/overall.ts           overall(), traitAdjust()
packages/people/src/player.ts            generatePlayer()
packages/people/src/coach.ts             generateCoach(), generateCoachPool()
packages/people/src/team.ts              generateTeam(), buildRoster(), buildDepthChart(), color helpers
packages/people/src/league.ts            generateLeague()
packages/people/src/index.ts
packages/lab/src/cli.ts                  `npm run lab -- league --teams 16 --seed 7 [--json out.json]`
packages/lab/src/report.ts               formatLeagueReport()
tests live beside sources as *.test.ts
```

---

### Task 1: Workspace and seeded random generator

**Files:**
- Create: `package.json`, `tsconfig.base.json`, `vitest.config.ts`, `.gitignore`, `packages/core/package.json`, `packages/core/tsconfig.json`, `packages/core/src/rng.ts`, `packages/core/src/index.ts`
- Test: `packages/core/src/rng.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface Rng {
    next(): number;                         // [0,1)
    int(min: number, max: number): number;  // inclusive
    normal(mean: number, sd: number): number;
    chance(p: number): boolean;
    pick<T>(items: readonly T[]): T;
    weighted<T>(items: readonly { item: T; weight: number }[]): T;
    shuffle<T>(items: readonly T[]): T[];   // returns new array
    fork(label: string): Rng;               // independent stream, deterministic from parent seed + label
  }
  export function createRng(seed: number): Rng;
  ```

- [ ] **Step 1:** `git init` in `C:\Users\rmaid\projects\football-gm` (the spec folder already exists there). Create the root `package.json` with `"private": true`, `"type": "module"`, `"workspaces": ["packages/*"]`, `"engines": {"node": ">=22"}`, and scripts `test` (`vitest run`), `typecheck` (`tsc -b packages/*`), `lab` (`tsx packages/lab/src/cli.ts`). Dev-dependencies: `typescript@^5`, `vitest@^3`, `tsx@^4`. `vitest.config.ts` uses `test.projects: ['packages/*']`. Each package `tsconfig.json` sets `composite: true` and extends the base. `.gitignore` covers `node_modules`, `dist`, and `*.local.json`.

- [ ] **Step 2: Write failing tests** in `rng.test.ts`:
  ```ts
  test('same seed, same sequence', () => {
    const a = createRng(42), b = createRng(42);
    expect(Array.from({ length: 5 }, () => a.next())).toEqual(Array.from({ length: 5 }, () => b.next()));
  });
  test('fork is deterministic and independent of call order', () => {
    const p1 = createRng(7), p2 = createRng(7);
    p2.next(); // consuming the parent must not change a fork
    expect(p1.fork('players').next()).toBe(p2.fork('players').next());
    expect(p1.fork('players').next()).not.toBe(p1.fork('coaches').next());
  });
  test('int is inclusive and in range', () => {
    const r = createRng(1), seen = new Set<number>();
    for (let i = 0; i < 2000; i++) seen.add(r.int(1, 3));
    expect([...seen].sort()).toEqual([1, 2, 3]);
  });
  test('normal has roughly the right mean and sd', () => {
    const r = createRng(3), xs = Array.from({ length: 20000 }, () => r.normal(60, 10));
    const m = xs.reduce((s, x) => s + x, 0) / xs.length;
    const sd = Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / xs.length);
    expect(m).toBeCloseTo(60, 0); expect(sd).toBeGreaterThan(9.5); expect(sd).toBeLessThan(10.5);
  });
  test('weighted respects zero weight', () => {
    const r = createRng(5);
    for (let i = 0; i < 500; i++) expect(r.weighted([{ item: 'a', weight: 0 }, { item: 'b', weight: 1 }])).toBe('b');
  });
  ```

- [ ] **Step 3: Run** `npm install && npx vitest run packages/core`. Expected: FAIL (module not found).

- [ ] **Step 4: Implement `createRng`.** Use mulberry32 for the stream. `fork(label)` derives its seed by hashing the *original* seed and the label with FNV-1a, not the current state, so the order of calls never matters. `normal` uses Box–Muller.

- [ ] **Step 5: Run** `npx vitest run packages/core && npm run typecheck`. Expected: PASS.

- [ ] **Step 6: Commit** with `git add -A && git commit -m "chore: workspace and seeded rng"`.

---

### Task 2: Football types, rating profiles and overall

**Files:**
- Create: `packages/core/src/football.ts`, `packages/people/package.json`, `packages/people/tsconfig.json`, `packages/people/src/data/ratings.ts`, `packages/people/src/data/overall.ts`, `packages/people/src/overall.ts`
- Test: `packages/people/src/overall.test.ts`

**Interfaces:**
- Produces (in `@fgm/core`):
  ```ts
  export const POSITIONS = ['QB','RB','FB','WR','TE','OT','OG','C','EDGE','IDL','LB','CB','S','K','P','LS'] as const;
  export type Position = typeof POSITIONS[number];
  export const RATING_GROUPS = {
    universal: ['speed','acceleration','agility','strength','stamina','durability','awareness','composure','discipline'],
    passing: ['shortAccuracy','mediumAccuracy','deepAccuracy','armStrength','throwRelease','fieldVision','pocketPresence','throwOnRun','ballSecurity'],
    carrying: ['vision','elusiveness','power','balance'],
    receiving: ['routeRelease','shortRoutes','deepRoutes','hands','contestedCatch','afterCatch'],
    blocking: ['passBlockPower','passBlockFinesse','runBlock','leadBlock','footwork'],
    front: ['powerRush','finesseRush','blockShedding','runRecognition','gapControl'],
    coverage: ['manCoverage','zoneCoverage','press','ballSkills','playRecognition'],
    defense: ['tackling','hitPower','pursuit'],
    kicking: ['kickPower','kickAccuracy','puntPower','puntAccuracy','hangTime','longSnap'],
    returns: ['returnVision','catchSecurity'],
  } as const;
  export type RatingKey = (typeof RATING_GROUPS)[keyof typeof RATING_GROUPS][number];
  export const RATING_KEYS: readonly RatingKey[];
  export type Ratings = Record<RatingKey, number>;
  export const ROSTER_MINIMUMS: Record<'QB'|'RB+FB'|'WR'|'TE'|'OT'|'OG'|'C'|'EDGE'|'IDL'|'LB'|'CB'|'S'|'K'|'P'|'LS', number>;
  export const ROSTER_SIZE = 53;
  ```
  (`ballSecurity` appears once; it serves passing and carrying.)
- Produces (in `@fgm/people`):
  - `POSITION_PROFILES: Record<Position, Partial<Record<RatingKey, { mean: number; sd: number }>>>`. Unlisted ratings use `{ mean: 28, sd: 10 }`.
  - `OVERALL_WEIGHTS: Record<Position, Partial<Record<RatingKey, number>>>`. Weights per position sum to 1.
  - `overall(ratings: Ratings, pos: Position): number`. Returns a weighted mean, rounded and clamped to 1–99.

- [ ] **Step 1: Write failing tests:**
  ```ts
  test('every position weight set sums to 1 and uses known keys', () => {
    for (const pos of POSITIONS) {
      const w = OVERALL_WEIGHTS[pos];
      expect(Object.keys(w).every(k => (RATING_KEYS as readonly string[]).includes(k))).toBe(true);
      expect(Object.values(w).reduce((s, x) => s + x!, 0)).toBeCloseTo(1, 6);
    }
  });
  test('QB overall is driven by passing, not tackling', () => {
    const base = Object.fromEntries(RATING_KEYS.map(k => [k, 40])) as Ratings;
    const qb = { ...base, shortAccuracy: 90, mediumAccuracy: 90, deepAccuracy: 85, armStrength: 88, fieldVision: 88, pocketPresence: 85, throwRelease: 85, awareness: 85 };
    expect(overall(qb, 'QB')).toBeGreaterThanOrEqual(80);
    expect(overall(qb, 'LB')).toBeLessThan(50);
  });
  test('universal ratings matter everywhere', () => {
    const base = Object.fromEntries(RATING_KEYS.map(k => [k, 60])) as Ratings;
    for (const pos of POSITIONS.filter(p => !['K','P','LS'].includes(p)))
      expect(overall({ ...base, speed: 90, awareness: 90 }, pos)).toBeGreaterThan(overall(base, pos));
  });
  test('profiles only reference real ratings and sane values', () => {
    for (const pos of POSITIONS) for (const [k, v] of Object.entries(POSITION_PROFILES[pos])) {
      expect((RATING_KEYS as readonly string[]).includes(k)).toBe(true);
      expect(v!.mean).toBeGreaterThan(10); expect(v!.mean).toBeLessThan(90); expect(v!.sd).toBeGreaterThan(0);
    }
  });
  ```

- [ ] **Step 2: Run** `npx vitest run packages/people`. Expected: FAIL.

- [ ] **Step 3: Implement** `football.ts`, both data files and `overall()`. Each position weights 5–9 ratings. Speed or awareness carries at least 0.08 at every non-specialist position. Profile means for a position's core ratings sit at 58–66 with sd 9–12, so talent spread comes from Task 4's talent factor. Physical ratings follow position bodies: OL strength is high and speed low, CB speed is high, and so on. Kickers, punters and long snappers have only kicking and universal profiles.

- [ ] **Step 4: Run** `npx vitest run packages/people && npm run typecheck`. Expected: PASS.

- [ ] **Step 5: Commit** with message `feat: positions, ratings, profiles and overall`.

---

### Task 3: Trait catalog and trait adjustment

**Files:**
- Create: `packages/people/src/data/traits.ts`, `packages/people/src/types.ts` (Trait types only here)
- Modify: `packages/people/src/overall.ts` (add `traitAdjust`)
- Test: `packages/people/src/traits.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export const SITUATION_TAGS = ['passPro','passRush','runBlock','runDefense','manCoverage','zoneCoverage','shortPass','deepPass',
    'underPressure','redZone','thirdDown','twoMinute','fourthQuarter','closeGame','puntReturn','kickReturn','fieldGoal','punt',
    'coldWeather','hotWeather','rain','wind','road','afterContact','openField','firstQuarter'] as const;
  export type SituationTag = typeof SITUATION_TAGS[number];
  export interface Trait {
    id: string; name: string; description: string;
    positions: Position[] | 'any'; tags: SituationTag[];   // applies when ANY tag matches
    mods: Partial<Record<RatingKey, number>>;            // each 2..6 or -6..-2
    rarity: number;                                      // relative weight
    negative: boolean;
  }
  export const TRAITS: readonly Trait[];
  export const TRAIT_CHECK_CAP = 8;
  export function traitAdjust(traitIds: readonly string[], key: RatingKey, tags: readonly SituationTag[]): number; // clamped to ±8
  ```

- [ ] **Step 1: Write failing tests:**
  ```ts
  test('catalog size and balance', () => {
    expect(TRAITS.length).toBeGreaterThanOrEqual(40);
    const neg = TRAITS.filter(t => t.negative).length;
    expect(neg).toBeGreaterThanOrEqual(12); expect(neg).toBeLessThanOrEqual(TRAITS.length - 12);
  });
  test('every trait has situation tags and small mods', () => {
    for (const t of TRAITS) {
      expect(t.tags.length).toBeGreaterThan(0);
      expect(new Set(TRAITS.map(x => x.id)).size).toBe(TRAITS.length);
      for (const v of Object.values(t.mods)) { expect(Math.abs(v!)).toBeGreaterThanOrEqual(2); expect(Math.abs(v!)).toBeLessThanOrEqual(6); expect(Math.sign(v!)).toBe(t.negative ? -1 : 1); }
    }
  });
  test('no silly or magical content', () => {
    const banned = /\b(magic|elemental|fire type|water type|ghost|undead|curse|banana|strawberr|immortal|zombie|wizard)\b/i;
    for (const t of TRAITS) expect(`${t.name} ${t.description}`).not.toMatch(banned);
  });
  test('trait applies only in matching situations and is capped', () => {
    const pr = TRAITS.find(t => t.id === 'punt_returner')!;
    expect(traitAdjust(['punt_returner'], 'returnVision', ['puntReturn'])).toBe(pr.mods.returnVision);
    expect(traitAdjust(['punt_returner'], 'returnVision', ['kickReturn'])).toBe(0);
    const stacked = TRAITS.filter(t => !t.negative && (t.mods.manCoverage ?? 0) > 0).map(t => t.id);
    expect(traitAdjust([...stacked, ...stacked], 'manCoverage', ['manCoverage','thirdDown','redZone','closeGame'])).toBeLessThanOrEqual(8);
  });
  ```

- [ ] **Step 2: Run.** Expected: FAIL.

- [ ] **Step 3: Implement** at least 40 traits. Required ids, because later plans reference them: `punt_returner`, `kick_returner`, `third_down_back`, `press_specialist`, `cold_weather`, `late_game_nerves`, `hesitant_under_pressure`, `fumble_prone_after_contact`, `slow_starter`, `red_zone_threat`, `ball_hawk`, `clutch_kicker`, `iron_man`, `two_minute_operator`, `road_warrior`, `rain_struggles`. Each description is one plain sentence about football behaviour.

- [ ] **Step 4: Run.** Expected: PASS.

- [ ] **Step 5: Commit** with message `feat: trait catalog with capped situational adjustment`.

---

### Task 4: Player generation

**Files:**
- Create: `packages/people/src/data/names.ts`, `packages/people/src/player.ts`
- Modify: `packages/people/src/types.ts`
- Test: `packages/people/src/player.test.ts`

**Interfaces:**
- Consumes: `createRng`, `Rng`, `Position`, `Ratings`, `POSITION_PROFILES`, `overall`, `TRAITS`.
- Produces:
  ```ts
  export type Gender = 'woman' | 'man';
  export interface Personality { ambition: number; loyalty: number; greed: number; workEthic: number; temperament: number; leadership: number; adaptability: number; confidence: number; }
  export interface Player {
    id: string; firstName: string; lastName: string; gender: Gender;
    age: number; heightIn: number; weightLb: number; college: string; experience: number; throwsLeft: boolean;
    position: Position; secondary: Position[];
    ratings: Ratings; potential: number; morale: number; condition: number; // condition 0..100, 100 = fresh
    personality: Personality; traits: string[];
  }
  export interface PlayerOptions { position: Position; talent?: number; age?: number; } // talent: z-score, default drawn
  export function generatePlayer(rng: Rng, id: string, opts: PlayerOptions): Player;
  export const FIRST_NAMES: { woman: readonly string[]; man: readonly string[] };
  export const LAST_NAMES: readonly string[];
  export const COLLEGES: readonly string[];
  ```

- [ ] **Step 1: Write failing tests:**
  ```ts
  const many = (pos: Position, n = 3000) => { const r = createRng(11); return Array.from({ length: n }, (_, i) => generatePlayer(r, `p${i}`, { position: pos })); };
  test('deterministic', () => {
    expect(generatePlayer(createRng(9), 'x', { position: 'WR' })).toEqual(generatePlayer(createRng(9), 'x', { position: 'WR' }));
  });
  test('all ratings are integers 1..99 and every key exists', () => {
    for (const p of many('CB', 500)) for (const k of RATING_KEYS) { expect(Number.isInteger(p.ratings[k])).toBe(true); expect(p.ratings[k]).toBeGreaterThanOrEqual(1); expect(p.ratings[k]).toBeLessThanOrEqual(99); }
  });
  test('off-position ratings are low', () => {
    const qbs = many('QB', 500);
    expect(qbs.reduce((s, p) => s + p.ratings.manCoverage, 0) / qbs.length).toBeLessThan(40);
  });
  test('gender has no effect on ratings', () => {
    const ps = many('WR', 6000), avg = (g: Gender) => { const s = ps.filter(p => p.gender === g); return s.reduce((t, p) => t + overall(p.ratings, 'WR'), 0) / s.length; };
    expect(ps.filter(p => p.gender === 'woman').length / ps.length).toBeGreaterThan(0.35);
    expect(Math.abs(avg('woman') - avg('man'))).toBeLessThan(1);
  });
  test('trait count 0..4, no duplicates, eligible, independent of talent', () => {
    const ps = many('LB', 4000);
    for (const p of ps) { expect(p.traits.length).toBeLessThanOrEqual(4); expect(new Set(p.traits).size).toBe(p.traits.length); }
    const byOvr = [...ps].sort((a, b) => overall(a.ratings, 'LB') - overall(b.ratings, 'LB'));
    const meanTraits = (xs: Player[]) => xs.reduce((s, p) => s + p.traits.length, 0) / xs.length;
    expect(Math.abs(meanTraits(byOvr.slice(0, 1000)) - meanTraits(byOvr.slice(-1000)))).toBeLessThan(0.15);
    const negShare = (xs: Player[]) => xs.flatMap(p => p.traits).filter(id => TRAITS.find(t => t.id === id)!.negative).length / xs.flatMap(p => p.traits).length;
    expect(Math.abs(negShare(byOvr.slice(0, 1000)) - negShare(byOvr.slice(-1000)))).toBeLessThan(0.06);
  });
  test('talent spread: elite players are rare', () => {
    const ps = many('RB', 5000), o = ps.map(p => overall(p.ratings, 'RB'));
    expect(o.filter(x => x >= 90).length / o.length).toBeLessThan(0.02);
    expect(o.filter(x => x >= 80).length / o.length).toBeGreaterThan(0.03);
  });
  test('name lists are large enough', () => {
    expect(FIRST_NAMES.woman.length).toBeGreaterThanOrEqual(250); expect(FIRST_NAMES.man.length).toBeGreaterThanOrEqual(250); expect(LAST_NAMES.length).toBeGreaterThanOrEqual(500);
  });
  ```

- [ ] **Step 2: Run.** Expected: FAIL.

- [ ] **Step 3: Implement `generatePlayer`.**
  - Gender is 50/50 and chosen independently of everything else.
  - Each rating is drawn from its profile normal plus `talent × sd × 0.9`, rounded and clamped. Talent is a standard normal unless `opts.talent` is given.
  - Height and weight come from position ranges. Age is 21–34 when not given. Experience is age − 22, with a minimum of 0.
  - Potential is `overall + max(0, normal(4, 4)) × (age < 26 ? 1 : 0.3)`, clamped to 99.
  - Traits: draw a count of 0–4 with weights 30/35/22/10/3, then choose eligible traits weighted by rarity, independently of talent.
  - Morale starts at 50. Condition starts at 100. Personality values are 1–99.
  - Names: common, varied names from many backgrounds, with no well-known current or historical NFL player full names. Use roughly a 4% chance of a hyphenated last name.
  - Colleges are fictional names, such as "Northern Plains State." Use at least 120.

- [ ] **Step 4: Run.** Expected: PASS.

- [ ] **Step 5: Commit** with message `feat: player generation`.

---

### Task 5: Coach generation and the pool guarantee

**Files:**
- Create: `packages/people/src/coach.ts`
- Modify: `packages/people/src/types.ts`
- Test: `packages/people/src/coach.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type CoachRole = 'HC' | 'OC' | 'DC' | 'ST';
  export const DEV_POSITIONS = ['QB','RB','WR','TE','OL','DL','LB','CB','S','ST'] as const; // ST = specialists
  export type DevPosition = typeof DEV_POSITIONS[number];
  export interface CoachRatings { playcalling: number; adjustments: number; gameManagement: number; discipline: number; morale: number; scouting: number; }
  export interface CoachPreferences { passRate: number; /* 0..1, share of passes in neutral situations */ aggression: number; tempo: number; deepShots: number; playAction: number; motion: number; blitz: number; manShare: number; /* 0..1 */ riskNearMidfield: number; }
  export interface Coach {
    id: string; firstName: string; lastName: string; gender: Gender; age: number;
    role: CoachRole | null; teamId: string | null;
    ratings: CoachRatings; development: Record<DevPosition, number> & { offense: number; defense: number };
    preferences: CoachPreferences; personality: { flexibility: number; confidence: number; temperament: number; loyalty: number; ambition: number };
    defensiveFront: '4-3' | '3-4';
  }
  export const COACH_AREAS: readonly string[]; // 6 CoachRatings keys + DEV_POSITIONS + 'offense' + 'defense' = 18 areas
  export function coachArea(c: Coach, area: string): number;
  export function generateCoach(rng: Rng, id: string, role: CoachRole | null): Coach;
  export function developmentFor(c: Coach, pos: DevPosition): number; // 0.7*position + 0.3*side (ST uses its own value only)
  export interface CoachPool { employed: Coach[]; unemployed: Coach[]; }
  export function generateCoachPool(rng: Rng, teamIds: readonly string[], unemployedCount?: number): CoachPool; // default unemployed = teamIds.length * 1.5, rounded
  ```

- [ ] **Step 1: Write failing tests:**
  ```ts
  test('every coach has a real strength', () => {
    const r = createRng(2);
    for (let i = 0; i < 2000; i++) expect(Math.max(...COACH_AREAS.map(a => coachArea(generateCoach(r, `c${i}`, null), a)))).toBeGreaterThanOrEqual(80);
  });
  test('offense and defense development pull against each other', () => {
    const r = createRng(4), cs = Array.from({ length: 4000 }, (_, i) => generateCoach(r, `c${i}`, null));
    const both = cs.filter(c => c.development.offense >= 75 && c.development.defense >= 75).length / cs.length;
    expect(both).toBeLessThan(0.06); // rare: only the ~5% independent draws or chosen strengths
    const xs = cs.map(c => c.development.offense), ys = cs.map(c => c.development.defense);
    expect(pearson(xs, ys)).toBeLessThan(-0.4);
  });
  test('position development matters more than side', () => {
    const c = generateCoach(createRng(1), 'c', 'OC');
    c.development.QB = 90; c.development.offense = 50; const a = developmentFor(c, 'QB');
    c.development.QB = 50; c.development.offense = 90; const b = developmentFor(c, 'QB');
    expect(a).toBeGreaterThan(b);
  });
  test.each([16, 32])('pool guarantee at %i teams', (n) => {
    for (let seed = 1; seed <= 25; seed++) {
      const pool = generateCoachPool(createRng(seed), Array.from({ length: n }, (_, i) => `t${i}`));
      expect(pool.employed).toHaveLength(n * 4);
      for (const t of Array.from({ length: n }, (_, i) => `t${i}`)) expect(pool.employed.filter(c => c.teamId === t).map(c => c.role).sort()).toEqual(['DC','HC','OC','ST']);
      for (const area of COACH_AREAS) {
        expect(pool.employed.filter(c => coachArea(c, area) >= 80).length).toBeGreaterThanOrEqual(3);
        expect(pool.unemployed.filter(c => coachArea(c, area) >= 80).length).toBeGreaterThanOrEqual(1);
      }
    }
  });
  test('no labels anywhere', () => {
    const json = JSON.stringify(generateCoachPool(createRng(3), ['a','b']));
    expect(json).not.toMatch(/archetype|label|"type"|tactician|teacher|motivator|guru/i);
  });
  ```
  Add a local `pearson(xs, ys)` helper to the test file.

- [ ] **Step 2: Run.** Expected: FAIL.

- [ ] **Step 3: Implement.**
  - Draw every area from normal(58, 12).
  - Side development: `offense = normal(60, 14)`. With 95% probability, `defense = clamp(118 − offense + normal(0, 9))`; otherwise draw defense independently.
  - Each position's development is its side value + normal(0, 10).
  - Strength: pick 1 area (70%), 2 (25%) or 3 (5%) and set each to 80–94. Then set one other area to 30–50 with 75% probability.
  - Preferences: OC passRate 0.45–0.65, and so on. Front: 55% 4-3.
  - `generateCoachPool`: generate HC/OC/DC/ST for each team, plus unemployed coaches. Then repair. While an area lacks 3 employed or 1 unemployed coach at ≥ 80, choose a coach in the short group with fewer than 3 strengths, using the rng, and raise that area to 80–88. If the area is a side or that side's position, keep the opposite side under the anti-correlation rule.

- [ ] **Step 4: Run.** Expected: PASS.

- [ ] **Step 5: Commit** with message `feat: coach generation with guaranteed strengths`.

---

### Task 6: Teams, rosters and depth charts

**Files:**
- Create: `packages/people/src/data/teams.ts`, `packages/people/src/team.ts`
- Modify: `packages/people/src/types.ts`
- Test: `packages/people/src/team.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface TeamColors { primary: string; secondary: string; text: string; } // #rrggbb; text is readable on primary
  export interface DepthChart { offense: Record<'QB'|'RB'|'FB'|'WR1'|'WR2'|'WR3'|'TE1'|'TE2'|'LT'|'LG'|'C'|'RG'|'RT', string[]>;
    defense: Record<string, string[]>;  // slots depend on front: 4-3 → LE,DT1,DT2,RE,WLB,MLB,SLB,CB1,CB2,NB,FS,SS ; 3-4 → LE,NT,RE,LOLB,LILB,RILB,ROLB,CB1,CB2,NB,FS,SS
    special: Record<'K'|'P'|'LS'|'KR'|'PR'|'H', string[]>; } // player ids, best first
  export interface Team { id: string; city: string; nickname: string; abbreviation: string; colors: TeamColors; players: Player[]; coachIds: Record<CoachRole, string>; depth: DepthChart; }
  export function buildRoster(rng: Rng, teamId: string, front: '4-3' | '3-4', preferences: CoachPreferences): Player[]; // 53
  export function buildDepthChart(players: Player[], front: '4-3' | '3-4'): DepthChart;
  export function contrastRatio(a: string, b: string): number;   // WCAG
  export function colorDistance(a: string, b: string): number;   // CIEDE2000 or CIE76 on Lab
  export const NFL_NICKNAMES: readonly string[];               // blocklist, in data/teams.ts
  export function generateTeams(rng: Rng, count: 16 | 32): Array<Pick<Team, 'id'|'city'|'nickname'|'abbreviation'|'colors'>>;
  ```

- [ ] **Step 1: Write failing tests:**
  ```ts
  const groupCount = (ps: Player[], g: string) => ps.filter(p => g === 'RB+FB' ? ['RB','FB'].includes(p.position) : p.position === g).length;
  test('rosters are 53 and meet minimums across many seeds and both fronts', () => {
    for (let seed = 1; seed <= 200; seed++) for (const front of ['4-3', '3-4'] as const) {
      const ps = buildRoster(createRng(seed), 't', front, generateCoach(createRng(seed), 'c', 'DC').preferences);
      expect(ps).toHaveLength(53);
      for (const [g, min] of Object.entries(ROSTER_MINIMUMS)) expect(groupCount(ps, g)).toBeGreaterThanOrEqual(min);
    }
  });
  test('no duplicate full names on a team; ids unique', () => {
    for (let seed = 1; seed <= 100; seed++) { const ps = buildRoster(createRng(seed), 't', '4-3', generateCoach(createRng(1), 'c', 'OC').preferences);
      expect(new Set(ps.map(p => `${p.firstName} ${p.lastName}`)).size).toBe(53); expect(new Set(ps.map(p => p.id)).size).toBe(53); }
  });
  test('depth chart puts the best available first and covers every slot', () => {
    const ps = buildRoster(createRng(8), 't', '3-4', generateCoach(createRng(8), 'c', 'DC').preferences), d = buildDepthChart(ps, '3-4');
    for (const slots of [d.offense, d.defense, d.special]) for (const ids of Object.values(slots)) expect(ids.length).toBeGreaterThanOrEqual(1);
    const qbs = d.offense.QB.map(id => ps.find(p => p.id === id)!);
    expect(overall(qbs[0].ratings, 'QB')).toBeGreaterThanOrEqual(overall(qbs[1].ratings, 'QB'));
    expect(d.defense).toHaveProperty('NT');
  });
  test.each([16, 32] as const)('teams are distinct, readable and fictional at %i', (n) => {
    const ts = generateTeams(createRng(5), n);
    expect(new Set(ts.map(t => t.city)).size).toBe(n); expect(new Set(ts.map(t => t.abbreviation)).size).toBe(n);
    for (const t of ts) { expect(NFL_NICKNAMES.map(s => s.toLowerCase())).not.toContain(t.nickname.toLowerCase());
      expect(contrastRatio(t.colors.text, t.colors.primary)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t.colors.primary, '#1d4a2c')).toBeGreaterThanOrEqual(1.6); } // visible on field green
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) expect(colorDistance(ts[i].colors.primary, ts[j].colors.primary)).toBeGreaterThan(12);
  });
  ```

- [ ] **Step 2: Run.** Expected: FAIL.

- [ ] **Step 3: Implement.**
  - `buildRoster`: start from the typical counts (QB 3, RB 3, FB 1, WR 6, TE 3, OT 4, OG 3, C 2, EDGE 5, IDL 5, LB 5, CB 6, S 4, K 1, P 1, LS 1 = 53). For 3-4: EDGE +1, IDL −1. For passRate > 0.58: WR +1, FB −1. Then re-check minimums and pad from typical if needed.
  - Talent per slot: starters normal(0.6, 0.8), backups normal(−0.4, 0.8). Assign secondary positions where ratings fit (for example a S with manCoverage ≥ 60 also lists CB).
  - Re-roll a duplicate full name.
  - `buildDepthChart`: rank by `overall` at the slot's position. Fill KR/PR from RB/WR/CB by returnVision + speed, and H from P.
  - `teams.ts`: at least 40 real US and Canadian city names, at least 60 original nicknames, the 32 NFL nicknames as `NFL_NICKNAMES` for the blocklist test, and a palette of at least 40 colors. Choose text color as black or white by contrast. Color distance uses Lab ΔE.

- [ ] **Step 4: Run.** Expected: PASS.

- [ ] **Step 5: Commit** with message `feat: teams, rosters and depth charts`.

---

### Task 7: League generation and the lab report

**Files:**
- Create: `packages/people/src/league.ts`, `packages/people/src/index.ts`, `packages/lab/package.json`, `packages/lab/src/cli.ts`, `packages/lab/src/report.ts`
- Test: `packages/people/src/league.test.ts`, `packages/lab/src/report.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface League { seed: number; version: 1; teams: Team[]; coaches: Coach[]; } // coaches = employed + unemployed (role null)
  export function generateLeague(seed: number, teamCount: 16 | 32): League;
  export function formatLeagueReport(league: League): string;
  ```
  Usage: `npm run lab -- league --teams 16 --seed 7` prints the report. `--json path` also writes the League JSON.

- [ ] **Step 1: Write failing tests:**
  ```ts
  test.each([16, 32] as const)('league of %i is complete and consistent', (n) => {
    const L = generateLeague(123, n);
    expect(L.teams).toHaveLength(n); expect(L.teams.every(t => t.players.length === 53)).toBe(true);
    const ids = [...L.teams.flatMap(t => t.players.map(p => p.id)), ...L.coaches.map(c => c.id)];
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of L.teams) for (const role of ['HC','OC','DC','ST'] as const) expect(L.coaches.find(c => c.id === t.coachIds[role])?.teamId).toBe(t.id);
    for (const t of L.teams) expect(t.depth.defense).toHaveProperty(L.coaches.find(c => c.id === t.coachIds.DC)!.defensiveFront === '3-4' ? 'NT' : 'MLB');
  });
  test('same seed gives identical JSON; different seed differs', () => {
    expect(JSON.stringify(generateLeague(77, 16))).toBe(JSON.stringify(generateLeague(77, 16)));
    expect(JSON.stringify(generateLeague(78, 16))).not.toBe(JSON.stringify(generateLeague(77, 16)));
  });
  test('league talent sits in a sensible band', () => {
    const L = generateLeague(5, 16), starters = L.teams.map(t => { const id = t.depth.offense.QB[0]; return overall(t.players.find(p => p.id === id)!.ratings, 'QB'); });
    const m = starters.reduce((s, x) => s + x, 0) / starters.length; expect(m).toBeGreaterThan(64); expect(m).toBeLessThan(80);
  });
  test('people packages never use Math.random or Date', async () => {
    const { readFileSync, readdirSync } = await import('node:fs');
    for (const dir of ['packages/core/src', 'packages/people/src', 'packages/people/src/data'])
      for (const f of readdirSync(dir).filter(f => f.endsWith('.ts') && !f.endsWith('.test.ts')))
        expect(readFileSync(`${dir}/${f}`, 'utf8')).not.toMatch(/Math\.random|new Date|Date\.now/);
  });
  // report.test.ts
  test('report lists every team with staff and starters, and no labels', () => {
    const out = formatLeagueReport(generateLeague(9, 16));
    expect(out.match(/^## /gm)).toHaveLength(16);
    expect(out).toMatch(/Head coach/); expect(out).toMatch(/QB/); expect(out).not.toMatch(/archetype|tactician|guru/i);
  });
  ```

- [ ] **Step 2: Run.** Expected: FAIL.

- [ ] **Step 3: Implement.**
  - `generateLeague` forks the rng into `teams`, `coaches` and `players:<teamId>`, so changing one team never shifts another.
  - Roster IDs look like `T03-P17`. Coach IDs look like `C042`.
  - `formatLeagueReport` prints one `## City Nickname (ABR)` section per team with the four coaches (name, age, ratings of 80 or more, front and run/pass lean) and the starting 22 with overall ratings and traits. It then prints a pool summary: unemployed coaches with ratings of 80 or more, by area.
  - `cli.ts` parses arguments without a library.

- [ ] **Step 4: Run** `npm test && npm run typecheck && npm run lab -- league --teams 16 --seed 7`. Expected: all tests pass, and a readable report prints.

- [ ] **Step 5: Run** `npm run lab -- league --teams 32 --seed 7 --json league32.local.json`. Expected: the file is written and ignored by git.

- [ ] **Step 6: Commit** with message `feat: league generation and lab report`.

---

## Done when

- `npm test` and `npm run typecheck` pass from a clean clone.
- The 16- and 32-team reports generate from a seed and repeat exactly.
- Show the owner a 16-team report. This is the first look at generated people. Faces come in project 6.

## Next plans

B (play engine core and viewer) consumes `Team`, `Player`, `Ratings`, `traitAdjust`, `Coach.preferences`, `DepthChart` and `createRng` exactly as defined here.
