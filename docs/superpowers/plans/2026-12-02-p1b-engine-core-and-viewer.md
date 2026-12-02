# Project 1, Plan B: Play Engine Core and Viewer — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Two generated teams play a watchable scrimmage: drives of real run and pass plays decided by linked checks, saved as a recording, and shown in a browser as 22 circles in team colors.

**Architecture:**
- New pure package `@fgm/sim`. Each player is an *actor* with an assignment brain, moved by speed and acceleration limits in fixed 1/30 s steps.
- Contests are *checks* computed through one rating function, `effective()`, which is where traits, fatigue and morale enter. Every check is logged.
- Plays are data: formations, fronts, route names and calls. Run blocking and coverage are rule modules that turn that data plus the opponent's alignment into per-actor assignments.
- A scrimmage runner strings plays into drives and writes a recording. Positions are 10 Hz quantized integers in absolute field coordinates.
- New package `@fgm/viewer` (Vite + canvas) only plays recordings back. `@fgm/lab` gains `scrimmage`, `stats` and `inspect` commands.

**Tech Stack:** TypeScript 5 strict, Vitest, tsx, Vite 6 (viewer only). Playwright MCP is used for the manual viewer check.

**Spec:** `docs/superpowers/specs/2026-12-01-people-and-game-sim-design.md`. Sections 6, 10, 12 and 14 apply. This is plan B of five. A (done): people. C: full play library and playbooks. D: full game, rules, clock, special teams, coach decisions. E: calibration.

**Builds on (plan A, merged):** `@fgm/core` (`createRng`, `Rng`, `Position`, `RatingKey`, `Ratings`) and `@fgm/people` (`League`, `Team`, `Player`, `Coach`, `CoachPreferences`, `DepthChart`, `traitAdjust`, `SituationTag`, `overall`, `generateLeague`).

## Scope of plan B

**In:**
- Kinematics, actors and effective ratings.
- Play data schema with a core library: 4 formations, 8 offensive plays, 3 fronts, 6 defensive calls, and mirroring.
- Checks: pass protection, pass rush, run block and double team/climb/pull, release, route break, man and zone coverage, QB progression with perceived openness, pressure feel, pocket movement, throwaway, scramble, throw accuracy, catch/break-up/interception, carrier vision, tackle miss/break/gang, fumble, out of bounds.
- Downs, distance and drives (scrimmage mode), simple coach play calls by preference.
- Recording, viewer, lab tools, and smoke-level realism bands.

**Out (later plans):**
- Plan D: clock, special teams, penalties, pre-snap recognition, audibles and motion, injuries, weather effects, fourth-down decisions, adjustments, and the GM lean.
- Plan C: the full library and playbooks.
- Plan E: calibration to pro ranges.

In scrimmage mode, a fourth down is handled as follows:
- Go for it on 4th and 2 or less beyond the offense's own 45.
- Otherwise record an "abstract punt" that flips possession 40 yards downfield, with touchback at the 20.
- These are clearly labelled in the recording.

## Global Constraints

- Ratings 1–99. Traits change performance only in matching situations and never trigger or force a play or outcome. Their combined effect in one check is capped at ±8 (`traitAdjust`). In `@fgm/sim`, `traitAdjust` may be called only inside `ratings.ts`.
- Morale effect is at most about ±3 rating points: linear, 0 → −3, 50 → 0, 100 → +3.
- Fatigue reduces physical ratings progressively. Plan B tracks fatigue within a scrimmage. Rotation comes in plan D.
- Same inputs, seed and engine version give an identical recording. `@fgm/sim` uses no `Math.random`, `Date` or I/O.
- Movement obeys each actor's speed and acceleration limits. Positions and results must always agree: no outcome may be decided where the picture contradicts it, such as a catch with the receiver more than 1.6 yd from the ball.
- The viewer draws only and never decides football. Circles show team color and position text. Home and away are distinguishable without color: home circles have a solid ring, away circles a dashed ring.
- Recording positions are at least 10 Hz. The recording is split into timed plays.
- Content is original and grounded: generic concept names (Dagger, Mesh, Inside Zone, Cover 3) only. No branding resembling DFL or DDS.
- Keyboard-usable viewer controls; honours `prefers-reduced-motion` (camera cuts instead of glides).

## Review Focus

1. **Unusual alignments:** trips, two tight ends or a fullback can leave a receiver uncovered in man, or a defender with no job. Expected: every eligible receiver has a man defender in man calls, and every defender has an assignment. Task 3 tests every offense × defense pairing in the core library.
2. **Sideline and goal line:** carriers near the edges must go out of bounds or score at the right spot, never run outside the field forever. Tasks 7 and 9 test out-of-bounds spotting, touchdowns, and spots clamped to 1..99.
3. **Plays that never end:** a QB who never throws or a carrier circling. Expected: every play whistles by 12 s; a held ball becomes a sack, throwaway or scramble. Task 8 checks the maximum play length over 2,000 plays.
4. **Mirroring:** a play run to the left should be the exact mirror of the same play to the right, given the mirrored alignment. Task 3 tests mirrored geometry; task 8 tests mirrored outcome rates.
5. **Ratings matter:** a GM who builds a strong line expects fewer sacks and more yards per carry. Task 10 tests that ratings change outcomes in the right direction.

---

## File Structure

```
packages/sim/package.json, tsconfig.json
packages/sim/src/index.ts
packages/sim/src/constants.ts        DT, FIELD, limits
packages/sim/src/kinematics.ts       vmax, amax, steer, intercept
packages/sim/src/ratings.ts          effective(), physical keys, morale/fatigue mods
packages/sim/src/actors.ts           Actor type, lineup from Team + DepthChart + personnel
packages/sim/src/checks.ts           CheckLog, Check, curve helpers (logistic, margin)
packages/sim/src/playbook/schema.ts  Formation, Front, OffensePlay, DefenseCall, Route types; mirror(); validate()
packages/sim/src/playbook/routes.ts  named routes (relative, outside-positive)
packages/sim/src/playbook/core.ts    core library data
packages/sim/src/playbook/align.ts   offense slots → positions; defense alignment rules; receiver ranks
packages/sim/src/rules/protection.ts pass-protection assignment rules
packages/sim/src/rules/runblock.ts   run concept blocking rules (insideZone, outsideZone, power)
packages/sim/src/rules/coverage.ts   coverage rules (c0, c1, c2, c3, c4) → per-defender assignment
packages/sim/src/brains/blocking.ts  pass block, run block, double/climb, pull, stalk, convoy
packages/sim/src/brains/rush.ts      pass rush, run fit, pursuit
packages/sim/src/brains/routes.ts    route runner, scramble drill
packages/sim/src/brains/coverage.ts  man (perception lag), zone (landmark + match), spy
packages/sim/src/brains/qb.ts        drop, progression, pressure, pocket, throwaway, scramble decision
packages/sim/src/brains/carrier.ts   ball-carrier vision
packages/sim/src/contact.ts          tackle attempts, fumble, collisions
packages/sim/src/ball.ts             snap, handoff, throw flight, catch resolution
packages/sim/src/engine.ts           simulatePlay()
packages/sim/src/calls.ts            simple coach play calling for scrimmage
packages/sim/src/scrimmage.ts        simulateScrimmage() → Recording
packages/sim/src/recording.ts        Recording types, quantize, encode/decode frames
packages/viewer/                     Vite app: index.html, src/main.ts, src/timeline.ts, src/camera.ts, src/draw.ts, src/ui.ts, public/recordings/
packages/lab/src/commands/{scrimmage,stats,inspect}.ts
```

---

### Task 1: Sim package and kinematics

**Files:**
- Create: `packages/sim/package.json` (deps `@fgm/core`, `@fgm/people`), `packages/sim/tsconfig.json` (references core and people), `packages/sim/src/constants.ts`, `packages/sim/src/kinematics.ts`, `packages/sim/src/index.ts`
- Modify: root `package.json` typecheck script to add `packages/sim`
- Test: `packages/sim/src/kinematics.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // constants.ts
  export const DT = 1 / 30;                 // seconds per step
  export const HALF_WIDTH = 26.65;          // yards; local y ∈ [−HALF_WIDTH, HALF_WIDTH], y < 0 = offense's left
  export const MAX_PLAY_SECONDS = 12;
  export const ENGINE_VERSION = 'b1';
  // kinematics.ts
  export interface Body { x: number; y: number; vx: number; vy: number }
  export interface Limits { vmax: number; amax: number }  // yd/s, yd/s²
  export function limitsFor(speed: number, acceleration: number, agility: number): Limits; // vmax = 4.9 + 0.047·speed; amax = (4.4 + 0.058·acceleration)·(0.92 + agility/1250)
  export interface SteerOpts { k?: number; cap?: number; arrive?: boolean }  // k scales vmax; cap = absolute speed cap
  export function steer(b: Body, lim: Limits, tx: number, ty: number, o?: SteerOpts): void; // mutates vx,vy only; decel up to 1.5·amax
  export function integrate(b: Body): void;   // x += vx·DT, y += vy·DT
  export function interceptPoint(chaser: Body, lim: Limits, target: Body, maxT?: number): { x: number; y: number; t: number };
  ```

- [ ] **Step 1: Write failing tests:**
  ```ts
  test('speed never exceeds vmax and acceleration never exceeds the cap', () => {
    const lim = limitsFor(90, 90, 80), b = { x: 0, y: 0, vx: 0, vy: 0 };
    let prev = { vx: 0, vy: 0 };
    for (let i = 0; i < 300; i++) { steer(b, lim, i < 150 ? 40 : -40, i % 60 < 30 ? 10 : -10, { arrive: false }); integrate(b);
      expect(Math.hypot(b.vx, b.vy)).toBeLessThanOrEqual(lim.vmax + 1e-9);
      expect(Math.hypot(b.vx - prev.vx, b.vy - prev.vy) / DT).toBeLessThanOrEqual(lim.amax * 1.5 + 1e-6); prev = { vx: b.vx, vy: b.vy }; }
  });
  test('faster players have higher vmax; a 40-yard dash takes 4.2–5.4 s for speed 60–99', () => {
    const dash = (s: number) => { const lim = limitsFor(s, s, s), b = { x: 0, y: 0, vx: 0, vy: 0 }; let t = 0; while (b.x < 40) { steer(b, lim, 100, 0, { arrive: false }); integrate(b); t += DT; } return t; };
    expect(dash(99)).toBeLessThan(dash(60)); expect(dash(99)).toBeGreaterThan(4.2); expect(dash(60)).toBeLessThan(5.4);
  });
  test('arrive stops near the target without overshooting by more than 0.3 yd', () => {
    const lim = limitsFor(80, 80, 80), b = { x: 0, y: 0, vx: 0, vy: 0 }; let maxX = 0;
    for (let i = 0; i < 200; i++) { steer(b, lim, 10, 0); integrate(b); maxX = Math.max(maxX, b.x); }
    expect(Math.abs(b.x - 10)).toBeLessThan(0.1); expect(maxX).toBeLessThan(10.3);
  });
  test('interceptPoint leads a moving target', () => {
    const p = interceptPoint({ x: 0, y: 0, vx: 0, vy: 0 }, limitsFor(80, 80, 80), { x: 10, y: 0, vx: 0, vy: 6 });
    expect(p.y).toBeGreaterThan(3); expect(p.t).toBeGreaterThan(0);
  });
  ```
- [ ] **Step 2: Run** `npx vitest run packages/sim`. Expected: FAIL (modules missing).
- [ ] **Step 3: Implement** with the formulas in the interface comments. `interceptPoint` iterates the time estimate 4 times with `t = dist/vmax`, clamped by `maxT` (default 2.2).
- [ ] **Step 4: Run** `npx vitest run packages/sim && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** with message `feat(sim): package and kinematics`.

---

### Task 2: Actors, lineups and effective ratings

**Files:**
- Create: `packages/sim/src/ratings.ts`, `packages/sim/src/actors.ts`
- Test: `packages/sim/src/ratings.test.ts`, `packages/sim/src/actors.test.ts`

**Interfaces:**
- Consumes: `Team`, `Player`, `DepthChart`, `traitAdjust`, `SituationTag`, `limitsFor`.
- Produces:
  ```ts
  // ratings.ts
  export const PHYSICAL_KEYS: readonly RatingKey[]; // speed, acceleration, agility, strength
  export interface RatingCtx { tags: readonly SituationTag[] }
  export function moraleMod(morale: number): number;            // linear −3..+3
  export function fatigueMod(fatigue: number): number;          // fatigue 0..1 → 0..−15, physical keys only
  export function effective(a: Actor, key: RatingKey, ctx: RatingCtx): number; // base + traitAdjust + morale + (physical ? fatigue : 0), clamped 1..99
  // actors.ts
  export type Side = 'O' | 'D';
  export interface Actor extends Body {
    id: string;            // `${side}:${slot}` e.g. 'O:X', 'D:FS'
    playerId: string; side: Side; slot: string; pos: Position;
    base: Ratings; traits: string[]; morale: number; fatigue: number; // fatigue 0..1
    lim: Limits;           // recomputed at snap from effective speed/accel/agility
    brain: string;         // current assignment label, e.g. 'route:dig', 'man:R1', 'passBlock'
    mem: Record<string, number | string | boolean | undefined>; // per-play scratch state
  }
  export type Personnel = '11' | '12' | '21' | '10';
  export function offenseLineup(team: Team, personnel: Personnel, fatigue: ReadonlyMap<string, number>): Map<string, Player>; // slot → player
  export function defenseLineup(team: Team, family: '4-3' | '3-4' | 'nickel', fatigue: ReadonlyMap<string, number>): Map<string, Player>;
  export function makeActor(p: Player, side: Side, slot: string, x: number, y: number, fatigue: number): Actor;
  ```
  - Offensive slot names: `QB, RB, FB, X, Z, H, Y, Y2, LT, LG, C, RG, RT`.
  - Personnel use:
    - `11`: X, Z, H, Y, RB.
    - `12`: X, Z, Y, Y2, RB.
    - `21`: X, Z, Y, FB, RB.
    - `10`: X, Z, H, H2, RB.
  - Defensive slot names come from the depth chart: `LE, DT1, DT2, RE, WLB, MLB, SLB, NT, LOLB, LILB, RILB, ROLB, CB1, CB2, NB, FS, SS`.
  - `nickel` uses the team's front with SLB (4-3) or RILB (3-4) replaced by NB.
  - Lineups take the depth-chart order and skip any player whose fatigue is ≥ 0.85, if a backup exists. Plan B's simple rotation.

- [ ] **Step 1: Write failing tests:**
  ```ts
  test('morale and fatigue modifiers', () => {
    expect(moraleMod(0)).toBeCloseTo(-3); expect(moraleMod(50)).toBe(0); expect(moraleMod(100)).toBeCloseTo(3);
    expect(fatigueMod(0)).toBe(0); expect(fatigueMod(1)).toBeCloseTo(-15);
  });
  test('effective applies traits only in matching situations and fatigue only to physical keys', () => {
    const a = actorWith({ returnVision: 60, speed: 80, hands: 70 }, ['punt_returner'], { fatigue: 1 });
    expect(effective(a, 'returnVision', { tags: ['puntReturn'] })).toBe(65);
    expect(effective(a, 'returnVision', { tags: [] })).toBe(60);
    expect(effective(a, 'speed', { tags: [] })).toBe(65);
    expect(effective(a, 'hands', { tags: [] })).toBe(70);
  });
  test('only ratings.ts calls traitAdjust', () => { /* read packages/sim/src/**/*.ts (non-test) via fs; only ratings.ts may contain 'traitAdjust(' */ });
  test.each(['11', '12', '21', '10'] as const)('offense lineup %s has 11 distinct players incl. QB and five linemen', (pers) => {
    const L = generateLeague(3, 16), m = offenseLineup(L.teams[0], pers, new Map());
    expect(m.size).toBe(11); expect(new Set([...m.values()].map(p => p.id)).size).toBe(11);
    for (const s of ['QB', 'LT', 'LG', 'C', 'RG', 'RT']) expect(m.has(s)).toBe(true);
  });
  test('defense lineup for each family has 11 distinct players', () => { /* each team × '4-3'|'3-4'|'nickel' matching its front, 11 distinct */ });
  test('tired starters sit when a backup exists', () => {
    const L = generateLeague(3, 16), t = L.teams[0], rb1 = t.depth.offense.RB[0];
    expect(offenseLineup(t, '11', new Map([[rb1, 0.9]])).get('RB')!.id).not.toBe(rb1);
  });
  ```
  `actorWith` is a test helper that builds an Actor from a full 60-rating set plus overrides.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** `nickel` defense: 4-3 team drops SLB for NB; 3-4 team drops RILB for NB. H2 is the WR3 backup list's first unused WR.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** with message `feat(sim): actors, lineups, effective ratings`.

---

### Task 3: Play schema, routes, alignment and the core library

**Files:**
- Create: `packages/sim/src/playbook/schema.ts`, `routes.ts`, `align.ts`, `core.ts`
- Test: `packages/sim/src/playbook/playbook.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // schema.ts
  export interface Formation { id: string; name: string; personnel: Personnel; under: boolean; // under center vs shotgun
    slots: { slot: string; x: number; y: number }[] }        // local coords, offense to the right (strong side +y)
  export type RunConcept = 'insideZone' | 'outsideZone' | 'power';
  export interface OffensePlay { id: string; name: string; formationId: string; kind: 'run' | 'pass';
    run?: { concept: RunConcept; carrier: 'RB'; aimY: number };  // aim gap, local y at LOS
    routes?: Partial<Record<string, { route: RouteName; depth?: number }>>; // slot → route
    reads?: string[];                                         // progression order, slots
    protection?: 'slide' | 'man' ;                            // RB stays in when 'man' + blitz
    dropSteps: 0 | 3 | 5;                                     // 0 = gun catch-and-set
    tags: ('shortYardage' | 'quick' | 'deep')[] }
  export interface Front { id: string; name: string; family: '4-3' | '3-4' | 'nickel';
    slots: { slot: string; technique: number; depth: number; side: 'strong' | 'weak' | 'shade' }[] } // technique per standard numbering
  export type Shell = 'c0' | 'c1' | 'c2' | 'c3' | 'c4';
  export interface DefenseCall { id: string; name: string; frontId: string; shell: Shell; rushers: string[]; spy?: string; tags: ('blitz' | 'man' | 'zone')[] }
  export function mirrorFormation(f: Formation): Formation;   // y → −y
  export function validateLibrary(lib: Library): string[];   // empty = valid
  export interface Library { formations: Formation[]; offense: OffensePlay[]; fronts: Front[]; defense: DefenseCall[] }
  // routes.ts — paths relative to alignment; +dx downfield, +dy toward the receiver's own sideline ("outside")
  export type RouteName = 'go' | 'slant' | 'out' | 'in' | 'dig' | 'post' | 'corner' | 'curl' | 'comeback' | 'flat' | 'drag' | 'seam' | 'wheel' | 'angle' | 'checkdown' | 'whip';
  export function routePath(name: RouteName, depth: number | undefined, alignY: number, fieldCenterY?: number): { x: number; y: number }[]; // returns RELATIVE waypoints already converted to local ±y
  // align.ts
  export interface Alignment { slot: string; x: number; y: number }
  export function alignOffense(f: Formation, losY: number): Alignment[];  // shifts formation laterally to the hash (losY), keeps in bounds
  export function receiverRanks(off: Alignment[]): Record<string, string>; // slot → 'L1'|'L2'|'L3'|'R1'|'R2'|'R3'|'B' (widest = 1; backs 'B')
  export function alignDefense(front: Front, call: DefenseCall, off: Alignment[], ranks: Record<string, string>): Alignment[]; // 11
  // core.ts
  export const CORE_LIBRARY: Library;
  ```
  Core library, all original generic names:
  - **Formations:**
    - `gun-11-2x2` (Shotgun Doubles)
    - `gun-11-trips` (Shotgun Trips Right)
    - `sb-12` (Singleback Two TE)
    - `i-21` (I Formation)
  - **Offense plays:**
    - `iz-gun` Inside Zone (gun-11-2x2)
    - `oz-sb` Outside Zone (sb-12)
    - `power-i` Power (i-21)
    - `dagger-trips` Dagger: H seam, X dig 14, Y drag, RB check
    - `verts-2x2` Four Verticals
    - `mesh-2x2` Mesh: two drags at 2 and 5, Z corner, RB angle
    - `slantflat-2x2` Slant-Flat
    - `curlflat-sb` Curl-Flat
  - **Fronts:**
    - `43-over`
    - `34-odd`
    - `nickel-425`
  - **Defense calls:**
    - `c1-man` Cover 1 (nickel, rushers 4)
    - `c3-sky` Cover 3 (43-over, 4 rush)
    - `c2-zone` Cover 2 (nickel, 4)
    - `c4-quarters` Quarters (34-odd, 4)
    - `c0-blitz` Cover 0 (nickel, 6 rush)
    - `c3-fire` Fire Zone (34-odd, 5 rush incl. a LB, DE drops)

- [ ] **Step 1: Write failing tests:**
  ```ts
  test('core library validates', () => { expect(validateLibrary(CORE_LIBRARY)).toEqual([]); });
  test('validator catches common mistakes', () => {
    const bad = structuredClone(CORE_LIBRARY); bad.offense[0].formationId = 'nope'; bad.defense[0].rushers = ['XX'];
    const errs = validateLibrary(bad); expect(errs.some(e => /formation/.test(e))).toBe(true); expect(errs.some(e => /rusher/.test(e))).toBe(true);
  });
  test('every formation has 11 slots, 7 on the line, QB and 5 linemen, nobody offside', () => {
    for (const f of CORE_LIBRARY.formations) { expect(f.slots).toHaveLength(11);
      expect(f.slots.filter(s => s.x > -1.1).length).toBe(7); expect(f.slots.every(s => s.x <= -0.3)).toBe(true); }
  });
  test('mirroring flips geometry exactly', () => {
    for (const f of CORE_LIBRARY.formations) { const m = mirrorFormation(f);
      f.slots.forEach((s, i) => { expect(m.slots[i].x).toBe(s.x); expect(m.slots[i].y).toBe(-s.y); }); expect(mirrorFormation(m)).toEqual(f); }
  });
  test('routes break toward the correct side for left and right receivers', () => {
    const r = routePath('out', 10, 18), l = routePath('out', 10, -18);
    expect(r.at(-1)!.y).toBeGreaterThan(0); expect(l.at(-1)!.y).toBeLessThan(0);
    expect(routePath('slant', undefined, 18).at(-1)!.y).toBeLessThan(0); // slant breaks inside
  });
  test('every offense × defense pairing aligns 22 players with legal positions and full man coverage', () => {
    for (const p of CORE_LIBRARY.offense) for (const d of CORE_LIBRARY.defense) for (const losY of [-8, 0, 8]) {
      const f = CORE_LIBRARY.formations.find(x => x.id === p.formationId)!, off = alignOffense(f, losY), ranks = receiverRanks(off);
      const front = CORE_LIBRARY.fronts.find(x => x.id === d.frontId)!, def = alignDefense(front, d, off, ranks);
      expect(def).toHaveLength(11); expect(def.every(a => a.x >= 0.6)).toBe(true);
      for (const a of [...off, ...def]) expect(Math.abs(a.y)).toBeLessThanOrEqual(26.2);
    }
  });
  ```
  Task 5 adds the man-coverage assertions for these same pairings.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Defensive alignment: DL techniques from offensive line positions (0 = head-up C; 1 = C/G gap; 3 = outside G; 5 = outside T; 7/9 = TE inside/outside).
  - LBs at depth 4.5–5 over their technique.
  - CBs on the widest receiver each side (7 yd off, 1 yd outside leverage). NB on the slot (L2/R2) at 5 yd. Safeties at 12–14 yd and ±9.
  - c0 and c1 roll one safety to 9 yd.
  - Strong side is the side with more receivers (ties: TE side, then right).
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** with message `feat(sim): play schema, routes, alignment, core library`.

---

### Task 4: Checks framework, blocking rules and blocking/rush brains

**Files:**
- Create: `packages/sim/src/checks.ts`, `packages/sim/src/rules/protection.ts`, `packages/sim/src/rules/runblock.ts`, `packages/sim/src/brains/blocking.ts`, `packages/sim/src/brains/rush.ts`, `packages/sim/src/engine.ts`. Start it here with `World`, `stepWorld(w)` (brains → integrate → collisions) and `miniWorld(off, def, opts)`, the test harness that Tasks 4–7 use. Task 8 completes it.
- Test: `packages/sim/src/checks.test.ts`, `packages/sim/src/blocking.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // checks.ts
  export type CheckKind = 'passBlock' | 'runBlock' | 'shed' | 'release' | 'routeBreak' | 'read' | 'pressureFeel' | 'runLane' | 'throw' | 'catch' | 'tackle' | 'fumble' | 'mesh';
  export interface Check { t: number; kind: CheckKind; actors: string[]; inputs: Record<string, number>; chance?: number; margin?: number; outcome: string; ok: boolean }
  export class CheckLog { readonly items: Check[]; constructor(clock: () => number); add(c: Omit<Check, 't'>): Check }
  export const logistic: (x: number, scale: number) => number;  // 1/(1+e^(−x/scale))
  /** rating difference → margin with seeded noise; the single curve used by all opposed checks */
  export function opposed(rng: Rng, a: number, b: number, noiseSd: number): number; // (a − b) + normal(0, noiseSd)
  // rules
  export interface BlockAssignment { blocker: string; kind: 'pass' | 'help' | 'run' | 'double' | 'pull' | 'lead' | 'stalk' | 'chip'; target?: string; climbTo?: string; dir?: [number, number]; path?: [number, number][]; release?: number }
  export function protectionRules(play: OffensePlay, off: Alignment[], def: Alignment[], rushers: string[]): BlockAssignment[];
  export function runBlockRules(concept: RunConcept, aimY: number, off: Alignment[], def: Alignment[]): BlockAssignment[];
  // brains — every brain has this shape; World is defined in Task 8 and passed in
  export type Brain = (self: Actor, w: World) => void;
  export const passBlock: Brain, runBlock: Brain, passRush: Brain, runFit: Brain;
  ```
  Blocking check rules:
  - **Pass block:** on engagement, `margin = opposed(rng, 0.6·passBlock(Power|Finesse vs rush move) + 0.4·strength, 0.6·(powerRush|finesseRush) + 0.4·strength, 10)`. The move is chosen by the rusher: power if `powerRush ≥ finesseRush`.
    - `holdTime = clamp(2.75 + 0.045·margin + (help ? 1.1 : 0), 1.05, 7)` seconds.
    - Pocket push speed is `clamp(0.62 − 0.02·margin, 0.1, 1.3)` yd/s.
    - Log outcome as 'anchors' (≥3.4 s), 'holds' (≥2.5), or 'losing'.
  - **Run block:** `drive = clamp(1.3 + 0.03·margin, −0.9, 2.8)` yd/s along the block direction. `shedAt = clamp(1.5 + 0.03·margin, 0.35, 3.4)` s after engagement; earlier when the carrier is within 2.2 yd.
  - **Double team then climb:** the climb happens at 1.15 s, or when the second-level target crosses x < 3.
  - **Pulls:** follow `path`, then engage the target. Pass rush tags use `passRush`; blocking tags use `passPro` or `runBlock`.

- [ ] **Step 1: Write failing tests:**
  ```ts
  test('opposed margin centres on the rating difference', () => { const r = createRng(1); const xs = Array.from({ length: 4000 }, () => opposed(r, 80, 60, 10)); expect(mean(xs)).toBeCloseTo(20, 0); });
  test('CheckLog stamps time', () => { let t = 1.5; const log = new CheckLog(() => t); expect(log.add({ kind: 'read', actors: [], inputs: {}, outcome: 'x', ok: true }).t).toBe(1.5); });
  test('slide protection blocks every rusher in a 4-man rush and keeps the RB home vs 6', () => {
    // for c3-sky (4 rush) every rusher has a blocker; for c0-blitz (6 rush) the RB has a 'pass' assignment and at most one rusher is unblocked (hot)
  });
  test('inside zone: every OL has a run assignment; doubles climb to a linebacker', () => { /* runBlockRules('insideZone', ...) vs 43-over */ });
  test('power: backside guard pulls to the playside', () => { /* LG kind 'pull' with path ending y > 0 when aimY > 0 */ });
  test('stronger blockers hold longer on average', () => { /* simulate 2000 engagements via passBlock math helper `passBlockOutcome(rng, blocker, rusher, help)` exported from brains/blocking: mean holdTime(OL 85 vs DL 60) > mean(OL 60 vs DL 85) + 1.0 */ });
  test('a pass-rush trait helps only on pass rushes', () => { /* edge_bender adds to finesseRush under 'passRush' tags → higher mean margin */ });
  ```
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** the rules and brains as specified. Export `passBlockOutcome` and `runBlockOutcome` as pure helpers for testing. Brains call them on engagement, when the distance is under 1.45 yd.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** with message `feat(sim): checks, protection and run-block rules, blocking brains`.

---

### Task 5: Routes and coverage

**Files:**
- Create: `packages/sim/src/rules/coverage.ts`, `packages/sim/src/brains/routes.ts`, `packages/sim/src/brains/coverage.ts`
- Modify: `packages/sim/src/playbook/playbook.test.ts` (complete the man-coverage assertion)
- Test: `packages/sim/src/coverage.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type CoverAssignment = { kind: 'man'; target: string } | { kind: 'zone'; landmark: Landmark } | { kind: 'rush' } | { kind: 'spy'; target: 'QB' } | { kind: 'robber' };
  export type Landmark = 'deepL' | 'deepM' | 'deepR' | 'deepHalfL' | 'deepHalfR' | 'quarterL1' | 'quarterL2' | 'quarterR2' | 'quarterR1' | 'flatL' | 'flatR' | 'curlL' | 'curlR' | 'hookL' | 'hookR' | 'hookM';
  export function assignCoverage(call: DefenseCall, front: Front, def: Alignment[], off: Alignment[], ranks: Record<string, string>): Record<string, CoverAssignment>; // defender slot → assignment
  export const LANDMARKS: Record<Landmark, { x: number; y: number }>;  // x depth, y lateral (sign by side)
  export const routeRunner: Brain, scrambleDrill: Brain, manCover: Brain, zoneCover: Brain, spy: Brain;
  export function routeBreakOutcome(rng: Rng, receiver: Actor, defender: Actor, tags: SituationTag[]): { margin: number; foolSeconds: number }; // foolSeconds = clamp(0.06 + 0.012·margin, 0, 0.38)
  ```
  Behaviour, from the demo's lessons:
  - **Man:** the defender perceives the receiver as `past(lag)` position plus velocity × lag, so steady motion is anticipated. `lag = reaction (0.36 − 0.002·manCoverage) + foolSeconds` after a break. Cushion shrinks with depth; the defender turns and runs when the receiver is within 2.2 yd vertically.
  - **Zone:** move to the landmark, then match the nearest threat inside 9 yd with weight `1 − d/9`. Deep zones keep 3 yd over the deepest receiver in their area, using a lagged position plus velocity.
  - **Ball in the air:** defenders break on the throw after their reaction time.
  - **Release:** against press (CB within 1.5 yd at snap), a `release` check delays the route by `clamp(0.35 − 0.01·margin, 0, 0.7)` s.

- [ ] **Step 1: Write failing tests:**
  ```ts
  test('every eligible receiver is manned in c0 and c1, and every defender has a job', () => {
    for (const p of CORE_LIBRARY.offense) for (const d of CORE_LIBRARY.defense.filter(x => x.shell === 'c0' || x.shell === 'c1')) {
      const { off, def, ranks, front } = setup(p, d);
      const cov = assignCoverage(d, front, def, off, ranks);
      expect(Object.keys(cov)).toHaveLength(11);
      const eligible = off.filter(a => ['X', 'Z', 'H', 'H2', 'Y', 'Y2', 'RB', 'FB'].includes(a.slot)).map(a => a.slot);
      for (const e of eligible) expect(Object.values(cov).some(c => c.kind === 'man' && c.target === e)).toBe(true);
    }
  });
  test('zone shells cover their landmarks', () => { /* c3: exactly deepL, deepM, deepR present; c2: deepHalfL/R; c4: four quarters */ });
  test('man defender stays within 2.5 yd of a go route for 3 s when ratings are equal', () => { /* run a mini-world: receiver on 'go' vs CB in man; median max separation over 200 seeds < 2.5 */ });
  test('a sharp break creates more separation for a better route runner', () => { /* routeBreakOutcome: rr 90 vs cov 60 mean foolSeconds > rr 60 vs cov 90 */ });
  test('deep third defender stays deeper than the deepest receiver in his third', () => { /* verts vs c3-sky mini-world for 3 s: deepL.x > max receiver x in left third − 0.5 at every step */ });
  ```
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Use the `miniWorld` harness from Task 4.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** with message `feat(sim): routes and coverage`.

---

### Task 6: Quarterback, throw and catch

**Files:**
- Create: `packages/sim/src/brains/qb.ts`, `packages/sim/src/ball.ts`
- Test: `packages/sim/src/qb.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export const qbPass: Brain, qbHandoff: Brain;
  export interface ThrowEval { target: string; x: number; y: number; flight: number; open: number } // open = min(arrival separation, lane + 0.5) in yards
  export function evaluateThrow(w: World, qb: Actor, receiver: Actor): ThrowEval;
  export function perceivedOpen(rng: Rng, e: ThrowEval, qb: Actor, ctx: RatingCtx): number; // e.open + normal(0, 2.1·(1 − fieldVision/110))
  export function throwBall(w: World, qb: Actor, e: ThrowEval, hurried: number): void;      // accuracy σ = dist·0.021·(1.9 − acc/100)·hurried, acc by depth: short <10, medium 10–20, deep >20
  export function resolveCatch(w: World): void;   // at arrival: catch / break-up / interception / incomplete, as in spike: reach, contest, hands, ballSkills
  ```
  Decision rules:
  - **Openness:** a defender can reach the catch point if `d0 − (v0·react + vmax·(t − react) − (vmax − v0)²/(2·amax)) < open`. Use this physical model, not current distance.
  - **Progression:** reads start at 1.5 s for gun drops, or at drop end for under center.
    - Each read lasts `clamp(0.62 − 0.003·fieldVision, 0.25, 0.6)` s.
    - A route that hasn't developed waits up to 3 × 0.2 s.
    - Required openness is 1.5 yd, or 2.8 yd for targets more than 22 yd downfield. It drops 0.3 per lap through the reads, 0.7 once pressure is felt, and 0.4 when a rusher is within 2.5 yd.
    - Throws over 48 yd are never chosen.
  - **Pressure feel:** when an unblocked or winning rusher comes within 4 yd: `p = clamp(0.35 + 0.006·pocketPresence − (rusher behind QB ? 0.25 : 0), 0.1, 0.97)`. If felt: move away from the pressure, then check for a run lane.
  - **Run lane:** the best lane width ahead out to 8 yd. Take off if `width > 1.75 − 0.03·(speed − 70)`. Checked after read 3 and on pressure.
  - **Throwaway:** when pressure is felt within 2.2 yd outside the tackle box after a full lap, or at 5.2 s.
  - **Sack:** an otherwise unresolved hold is resolved by tackles (Task 7).
  - **Interception:** if the nearest defender is closer to the ball than the receiver by 0.2 yd and within 1 yd, there is a 28% base chance, scaled by `ballSkills`.

- [ ] **Step 1: Write failing tests:**
  ```ts
  test('a covered receiver reads as less open than a free one', () => { /* staged world: same route, defender at 1 yd vs 7 yd; evaluateThrow open smaller */ });
  test('perceived openness is noisier for poor field vision', () => { /* sd of perceived − actual over 4000 draws: vision 50 > vision 90 */ });
  test('accuracy: deep throws scatter more and pressure scatters more', () => { /* mean miss distance: 35 yd > 10 yd; hurried 1.7 > 1 */ });
  test('catch is impossible beyond reach and likely when uncontested', () => { /* ball 2.5 yd from receiver → incomplete always; on target, no defender within 3 yd → caught ≥ 85% */ });
  test('QB never throws beyond 48 yd and throws away rather than eat a sack late', () => { /* mini-world with blanket coverage and slow rush: outcome throwaway or scramble by 5.2 s */ });
  test('a hesitant_under_pressure QB holds longer under pressure', () => { /* compare mean time-to-throw under a 3-man free rush, trait vs none */ });
  ```
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** The throw arc's apex is `0.4 + 0.07·distance` yd, for display. The receiver steers to the ball's landing point after the throw.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** with message `feat(sim): quarterback decisions, throws and catches`.

---

### Task 7: Ball carrier, pursuit, tackling and the run game

**Files:**
- Create: `packages/sim/src/brains/carrier.ts`, `packages/sim/src/contact.ts`
- Modify: `packages/sim/src/brains/rush.ts` (pursuit), `packages/sim/src/ball.ts` (snap, mesh/handoff)
- Test: `packages/sim/src/carrier.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export const carrier: Brain, pursue: Brain, convoy: Brain;
  export function attemptTackles(w: World): void;   // each step
  export function tackleChance(tackler: Actor, carrier: Actor, helpers: number, closingSpeed: number, engaged: boolean, hits: number, ctx: RatingCtx): number;
  export function resolveCollisions(w: World): void;
  ```
  Rules:
  - **Carrier vision:** sample headings from −1.5 to 1.5 rad in steps of 0.1, at lookahead 0.3, 0.65 and 1.05 s.
    - Score each heading by forward progress, a sideline penalty (none for QB slides, which give themselves up), threat from unblocked and blocked defenders (radius 3.2 and 1.7), and engaged-blocker crowding.
    - Turn rate is limited to 0.12 rad per step, scaled by `vision` and `agility`.
    - The run aim waypoints are followed until 1 yd past the line of scrimmage.
  - **Tackle:** attempted within 1.2 yd, with a 0.75 s cooldown per tackler.
    - Chance: `p = clamp(0.74 + 0.008·(tackling − (elusiveness or power, whichever the carrier uses: power when closing speed > 7)) + 0.14·helpers + (sack ? 0.12 : 0) − (closing > 11 ? 0.10 : 0) − (engaged ? 0.25 : 0) + 0.10·(hits − 1), 0.15, 0.97)`.
    - A miss slows the tackler (×0.3 for 0.95 s) and the carrier (×0.78).
    - A success wraps the carrier: the play goes dead 0.42 s later at the carrier's spot, with forward lean.
  - **Fumble:** on each successful tackle, `p = 0.012 · (1 + (60 − ballSecurity)/40)`, with `afterContact` tags. In plan B a fumble is always recovered by the nearest player at the spot.
  - **Out of bounds:** `|y| > HALF_WIDTH` ends the play at the crossing x.
  - **Touchdown:** absolute x ≥ 100.
  - **Pursuit:** use `interceptPoint`. Defensive backs in man coverage react 0.45 s late to scrambles. Linebackers do not pursue before their run read time `clamp(2.35 − 0.006·runRecognition + normal(0, 0.2), 1.4, 2.8)` s, unless the carrier is inside 3 yd.
  - **Collisions:** opposing players separate to 1.02 yd minimum and teammates to 0.95 yd, with soft separation. A carrier wrapped by a tackler shrinks to 0.7.

- [ ] **Step 1: Write failing tests:**
  ```ts
  test('tackle chance rises with tackling, helpers and repeated hits; falls when engaged', () => { /* monotonic checks on tackleChance */ });
  test('a carrier in open field runs toward the end zone, around a lone defender', () => { /* mini-world: carrier at x=0, defender at (6,0) standing: carrier passes with |y| > 1 when x = 6 */ });
  test('a carrier near the sideline goes out of bounds rather than running backward into pursuit', () => { /* carrier at y=25, pursuers inside: play ends OOB with x gain ≥ 0 */ });
  test('fumble rate stays low and rises for fumble-prone carriers', () => { /* 20000 tackles: base rate 0.5–2%; fumble_prone higher */ });
  test('power: the pulling guard reaches the hole before the back', () => { /* full run play mini-world vs 43-over: LG crosses y > 2 before RB x > −0.5 in ≥ 80% of 200 seeds */ });
  ```
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** with message `feat(sim): ball carrier, pursuit, tackling, run game`.

---

### Task 8: The play engine

**Files:**
- Complete: `packages/sim/src/engine.ts`, started in Task 4.
- Test: `packages/sim/src/engine.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface PlayInput { offense: Team; defense: Team; play: OffensePlay; call: DefenseCall; flip: boolean; // mirror to the left
    losX: number;            // offense's yard line 1..99 (distance from own goal)
    losY: number;            // hash: −8, 0, or 8
    down: 1 | 2 | 3 | 4; distance: number; fatigue: ReadonlyMap<string, number>; library: Library; seed: number }
  export interface Frame { t: number; pos: Float32Array; ball: [number, number, number]; holder: number } // pos = 22×(x,y) local; holder = actor index or −1
  export type PlayEnd = 'tackle' | 'outOfBounds' | 'touchdown' | 'incomplete' | 'interception' | 'fumble' | 'sack' | 'throwaway' | 'timeout';
  export interface PlayOutcome { end: PlayEnd; yards: number; spotX: number; possessionChange: boolean; ballCarrier?: string; passer?: string; target?: string;
    stats: { rushAtt?: string; passAtt?: string; completion?: boolean; sack?: boolean; int?: string; fumbleLost?: boolean } }
  export interface PlayResult { actors: Actor[]; frames: Frame[]; events: { t: number; kind: string; actor?: string }[]; checks: Check[]; outcome: PlayOutcome; deadAt: number }
  export interface World { t: number; rng: Rng; actors: Actor[]; byId: Map<string, Actor>; ball: BallState; log: CheckLog; input: PlayInput; /* + assignment maps */ }
  export function simulatePlay(input: PlayInput): PlayResult;
  export function miniWorld(...): World;   // test harness used by earlier tasks
  ```
  Loop:
  1. Pre-snap: 1.2 s of standing frames.
  2. Snap: shotgun ball travels 0.45 s.
  3. Each step: brains run, positions integrate, collisions resolve, tackles are attempted, then end conditions are checked.
  4. After the whistle: 1.4 s of deceleration frames, then stop.

  Fatigue gained per play: linemen 0.035, skill players 0.03 plus 0.004 per sprint second, adjusted by stamina: `× (1.4 − stamina/100)`. Engine-internal coordinates stay local; flip is applied to all y on input alignments and undone in recordings.

- [ ] **Step 1: Write failing tests:**
  ```ts
  const run = (seed: number, playId: string, callId: string, flip = false) => simulatePlay({ ...baseInput(playId, callId), seed, flip });
  test('deterministic', () => { expect(JSON.stringify(run(5, 'dagger-trips', 'c3-sky'))).toBe(JSON.stringify(run(5, 'dagger-trips', 'c3-sky'))); });
  test('invariants over 2000 plays: 11 per side, finite, in-field (±2 yd), speed limits, ends by 12 s', () => {
    for (let s = 1; s <= 2000; s++) { const p = CORE_LIBRARY.offense[s % 8], d = CORE_LIBRARY.defense[s % 6], r = run(s, p.id, d.id, s % 2 === 0);
      expect(r.actors.filter(a => a.side === 'O')).toHaveLength(11); expect(r.deadAt).toBeLessThanOrEqual(MAX_PLAY_SECONDS);
      for (const f of r.frames) for (let i = 0; i < 44; i++) expect(Number.isFinite(f.pos[i])).toBe(true);
      for (let k = 1; k < r.frames.length; k++) for (let i = 0; i < 22; i++) {
        const v = Math.hypot(r.frames[k].pos[2*i] - r.frames[k-1].pos[2*i], r.frames[k].pos[2*i+1] - r.frames[k-1].pos[2*i+1]) / (r.frames[k].t - r.frames[k-1].t);
        expect(v).toBeLessThanOrEqual(r.actors[i].lim.vmax + 1.0); // collisions may nudge
        expect(Math.abs(r.frames[k].pos[2*i+1])).toBeLessThanOrEqual(HALF_WIDTH + 2.5);
      }
    }
  });
  test('picture agrees with result: a catch only happens within 1.6 yd of the ball; a tackle only within 1.3 yd', () => { /* scan events vs frames */ });
  test('motion sanity: sharp direction flips without an event are rare', () => { /* flips (>100° within 0.2 s at > 2.5 yd/s, no event within 0.3 s) per play < 0.25 over 500 plays */ });
  test('mirrored plays produce mirrored outcome rates', () => { /* 400 seeds each side: |mean yards(flip) − mean yards(no flip)| < 1.0 for iz-gun and dagger-trips */ });
  test('every call pairing finishes with a legal outcome', () => { /* 8 × 6 × 10 seeds: outcome.end in PlayEnd; yards integer-ish; spotX within 0..100 */ });
  ```
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** the engine loop. Replace any temporary Task 5 stubs.
- [ ] **Step 4: Run** `npx vitest run packages/sim`. Expected: PASS. If the motion-sanity test fails, use superpowers:systematic-debugging on the offending brain. The demo found deep safeties and the MLB most prone to flips.
- [ ] **Step 5: Commit** with message `feat(sim): play engine`.

---

### Task 9: Recording, play calling and scrimmage

**Files:**
- Create: `packages/sim/src/recording.ts`, `packages/sim/src/calls.ts`, `packages/sim/src/scrimmage.ts`
- Test: `packages/sim/src/scrimmage.test.ts`, `packages/sim/src/recording.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // recording.ts — absolute field coords: x = yards from the HOME team's goal line (−10..110), y lateral; positions ×20, rounded to Int
  export interface TeamMeta { id: string; city: string; nickname: string; abbreviation: string; colors: TeamColors }
  export interface ActorMeta { playerId: string; name: string; pos: Position; side: 'home' | 'away' }
  export interface PlayRecord {
    index: number; startT: number; duration: number;    // seconds on the broadcast timeline
    offense: 'home' | 'away'; down: number; distance: number; losX: number; firstDownX: number;  // absolute
    offenseCall: { id: string; name: string }; defenseCall: { id: string; name: string };
    actors: ActorMeta[];                                 // 22, order matches frames
    hz: 10; frames: number[][];                          // each: [x0,y0,…,x21,y21, bx, by, bz, holder] ints
    events: { t: number; kind: string; actor?: number }[]; checks: Check[];
    summary: string;                                     // play-by-play line
    score: { home: number; away: number }; drive: number }
  export interface Recording { format: 1; engineVersion: string; seed: number; league: { seed: number; teamCount: number }; home: TeamMeta; away: TeamMeta; plays: PlayRecord[] }
  export function encodePlay(r: PlayResult, ctx: {...}): PlayRecord;
  export function framePositions(rec: PlayRecord, t: number): { pos: Float32Array; ball: [number, number, number]; holder: number }; // linear interpolation, shared with viewer
  // calls.ts
  export function callOffense(rng: Rng, coach: CoachPreferences, down: number, distance: number, lib: Library): { play: OffensePlay; flip: boolean };
  export function callDefense(rng: Rng, coach: CoachPreferences, down: number, distance: number, lib: Library): DefenseCall;
  // scrimmage.ts
  export interface ScrimmageOptions { league: League; homeId: string; awayId: string; seed: number; drivesEach: number; gapSeconds?: number } // gap default 8
  export function simulateScrimmage(o: ScrimmageOptions): Recording;
  ```
  Play-calling rules:
  - Pass probability = `coach.passRate`. Then:
    - 3rd/4th and ≥ 7: +0.30.
    - 3rd/4th and ≤ 2: −0.25.
    - 1st and 10: −0.03.
    - Clamp to 0.1..0.9.
  - The play is chosen uniformly within its kind. `flip` is chosen so strength is toward the wide side of the field.
  - Defense: blitz call with probability `blitz/250`. Otherwise man (`c1`) with probability `manShare·0.5`, else a zone call uniformly. On 3rd and ≥ 7, blitz chance × 1.3.

  Drives:
  - Each starts at the offense's own 25. Touchdown = 7 points (no extra point in plan B).
  - Turnovers flip possession at the spot. Fourth-down handling is as in scope. A drive caps at 20 plays.
  - Fatigue persists across plays and recovers 40% at each possession change.

- [ ] **Step 1: Write failing tests:**
  ```ts
  test('recording is deterministic and JSON-serialisable', () => { const o = opts(11); expect(JSON.stringify(simulateScrimmage(o))).toBe(JSON.stringify(simulateScrimmage(o))); });
  test('plays are timed back to back with gaps, and drives alternate', () => { /* startT[i+1] = startT[i] + duration[i] + gap; offense alternates when a drive ends */ });
  test('downs and distance are consistent', () => { /* after each play: gain ≥ distance → down 1 & 10 (or goal); else down+1, distance−gain; TD scores 7 */ });
  test('spots are clamped to the field and touchdowns happen at the goal line', () => { /* losX ∈ [1,99] for every play */ });
  test('framePositions interpolates between samples and matches samples exactly at sample times', () => { ... });
  test('quantisation error is under 0.05 yd', () => { /* encode/decode vs PlayResult frames */ });
  test('pass-happy coaches pass more', () => { /* 300 calls each: passRate 0.65 coach > 0.45 coach by ≥ 10 points */ });
  ```
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Encode by sampling the engine's 30 Hz frames every third frame, keeping the final frame. Summary lines are plain play-by-play, for example `"1st & 10 at own 25: Inside Zone, Jordan Gordon runs for 6 yards (tackle by Will Ivers)."` Names come from the team players.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** with message `feat(sim): recording, play calling, scrimmage`.

---

### Task 10: Lab commands and smoke realism bands

**Files:**
- Create: `packages/lab/src/commands/scrimmage.ts`, `packages/lab/src/commands/stats.ts`, `packages/lab/src/commands/inspect.ts`, `packages/sim/src/bands.test.ts`
- Modify: `packages/lab/src/cli.ts` (dispatch subcommands; keep `league`), `packages/lab/package.json` (dep `@fgm/sim`)

**Interfaces:**
- Commands:
  - `npm run lab -- scrimmage --seed 7 --home T01 --away T02 --drives 8 [--league-seed 7 --teams 16] --out packages/viewer/public/recordings/scrimmage.json`
  - `npm run lab -- stats --plays 2000 --seed 1` prints per-concept and overall bands.
  - `npm run lab -- inspect --play dagger-trips --call c3-sky --seed 5` prints the checks.
- Produces: `export function playStats(n: number, seed: number): StatsSummary` in `packages/sim/src/stats.ts`, used by both the lab and the band test.

- [ ] **Step 1: Write failing tests** in `bands.test.ts` (smoke bands, not calibration; plan E tightens these):
  ```ts
  const s = playStats(3000, 1);
  test('rushing yards per carry 3.2–5.8, runs of 20+ under 8%', () => { expect(s.rush.ypc).toBeGreaterThan(3.2); expect(s.rush.ypc).toBeLessThan(5.8); expect(s.rush.long20Rate).toBeLessThan(0.08); });
  test('completion 52–75%, yards per attempt 5–9', () => { ... });
  test('sacks 3–11% of dropbacks; interceptions ≤ 5% of attempts; throwaways ≤ 8%', () => { ... });
  test('targets spread: no single route slot gets > 55% of targets on any pass play with 4+ routes', () => { ... });  // the demo's checkdown bias
  test('touchdowns of 40+ yards are under 3% of plays', () => { ... });                                              // the demo's breakaway bias
  test('ratings matter: a +12 offensive line produces fewer sacks and more yards per carry', () => { /* playStats with OL boost hook: sacks lower and ypc higher */ });
  ```
  `playStats` takes an optional `tweak(team: Team) => Team` to apply the OL boost.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** `playStats` and the commands. If bands fail, tune only named curve constants in brains/checks, and record each change with its before/after numbers in the commit message.
- [ ] **Step 4: Run** `npm test && npm run lab -- stats --plays 2000 --seed 1`. Expected: all pass, and a readable band table prints.
- [ ] **Step 5: Commit** with message `feat(lab): scrimmage, stats and inspect commands; smoke realism bands`.

---

### Task 11: Viewer

**Files:**
- Create: `packages/viewer/package.json` (dev deps `vite@^6`; deps `@fgm/sim` for types and `framePositions`), `packages/viewer/tsconfig.json`, `packages/viewer/index.html`, `packages/viewer/src/main.ts`, `packages/viewer/src/timeline.ts`, `packages/viewer/src/camera.ts`, `packages/viewer/src/draw.ts`, `packages/viewer/src/ui.ts`, `packages/viewer/public/recordings/.gitkeep`
- Modify: root `package.json` scripts: `"viewer": "vite packages/viewer"`. Add `packages/viewer/public/recordings/*.json` to `.gitignore`.
- Test: `packages/viewer/src/timeline.test.ts`, `packages/viewer/src/camera.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // timeline.ts
  export function locate(rec: Recording, t: number): { playIndex: number; local: number; phase: 'play' | 'between' }; // between = walking to the next formation
  export function positionsAt(rec: Recording, t: number): { pos: Float32Array; ball: [number, number, number]; holder: number; play: PlayRecord };
  //   between plays: players walk from the last frame of play i to the first frame of play i+1, at ≤ 4 yd/s, then hold
  export function scoreboardAt(rec: Recording, t: number): { home: number; away: number; down: number; distance: number; losX: number; firstDownX: number; offense: 'home' | 'away'; lastSummary: string };
  // camera.ts
  export function cameraTarget(ballX: number, offenseDir: 1 | -1): number;  // ball + 7 yd toward the offense's goal
  export function nextCamera(current: number, target: number, dt: number, reduced: boolean): number; // reduced → snap
  ```
  UI:
  - Header: home and away abbreviations with team colors, score, quarter placeholder "Scrimmage", down and distance, ball spot.
  - Field: horizontal, full width visible, yard numbers, hash marks, end zones tinted with team colors, line of scrimmage (blue) and first-down line (yellow).
  - Circles: radius 0.74 yd, fill = team primary, text = team `text` color, position label. Home circles have a solid ring and away circles a dashed ring. The ball holder gets a thick gold ring. Ball with shadow and arc height.
  - Sidebar (testing mode, on by default in plan B): the current play's checks as they happen, and a play-by-play list. The audience mode toggle hides checks.
  - Controls: play/pause (Space), seek (←/→ 5 s), speed ¼×/½×/1×/2× (1–4 keys), previous/next play (P/N), and a timeline scrubber. All are buttons with visible focus.
  - Loads `?rec=recordings/<file>.json`. Default `recordings/scrimmage.json`.

- [ ] **Step 1: Write failing tests:**
  ```ts
  test('locate walks plays and gaps in order', () => { /* synthetic 2-play recording: t inside play 0 → playIndex 0 phase play; t in gap → between; after end → last play end */ });
  test('positionsAt during a gap never moves anyone faster than 4 yd/s', () => { ... });
  test('scoreboard shows the state before a play during that play and updates after it', () => { ... });
  test('reduced motion snaps the camera', () => { expect(nextCamera(10, 40, 0.016, true)).toBe(40); expect(nextCamera(10, 40, 0.016, false)).toBeLessThan(40); });
  ```
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** the viewer modules and page. Pick a reasonable neutral dark theme. The Impeccable visual pass comes later, so keep styling in one CSS block.
- [ ] **Step 4: Run** `npx vitest run packages/viewer && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Manual check with Playwright MCP.**
  - Run `npm run lab -- scrimmage --seed 7 --drives 6 --out packages/viewer/public/recordings/scrimmage.json`, then `npm run viewer`.
  - Open the printed URL and take screenshots at three moments: a run, a pass in the air, and between plays.
  - Confirm:
    - Readable circles in both team colors.
    - Solid vs dashed rings.
    - Scoreboard updates after plays.
    - Checks appear in sync.
    - Keyboard controls work.
    - No console errors.
  - Record what you saw in the ledger.
- [ ] **Step 6: Commit** with message `feat(viewer): recording player with field, circles, scoreboard and checks`.

---

## Done when

- `npm test` and `npm run typecheck` pass, and every band in Task 10 holds.
- `npm run lab -- scrimmage …` then `npm run viewer` shows two generated teams playing drives that look like football.
- The owner watches a scrimmage. This is the spec's first "show the owner" milestone. Note everything they find wrong for plan C or D.

## Next plans

- **C (play library and playbooks):** extends `Library`, `RouteName`, `RunConcept`, fronts and shells, and adds coordinator playbooks with caps of 150 and 100, coverage validation, and weekly/offseason changes.
- **D (full game):** adds the clock, special teams, penalties, pre-snap recognition, motion and audibles, injuries, weather, fourth-down and clock decisions, halftime adjustments, and the GM lean, all on top of `simulatePlay` and the recording format.
