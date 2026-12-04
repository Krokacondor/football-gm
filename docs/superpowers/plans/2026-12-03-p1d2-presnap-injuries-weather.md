# Pre-snap, Injuries, Weather and Adjustments Implementation Plan (Project 1, Plan D2)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add what plan D left out of a real game:
- home sites with climates, weather and the home crowd;
- pre-snap motion (and illegal motion), disguise, recognition, QB audibles and defensive checks, alerts and rotations;
- in-game rotation;
- injuries within a game and across a season, lower in the preseason;
- the coaches' between-drive and halftime adjustments.

Weather is shown on the field.

**Architecture:**
- **Teams get a home site.** It holds a city, an optional state, a country, a climate, a dome flag and fan support. Defaults are generated, any field can be changed later, and climates come from a catalog of climate types, each with example cities.
- **Weather.** A game's `Weather` comes from the home site's climate and the month. It becomes situation tags, which reach every rating through `effective()` via a condition-modifier table. Wind is physical: it moves kicks and widens deep throws.
- **Pre-snap.** `presnap/` runs in `game.ts` before each scrimmage snap:
  1. the coaches choose motion and disguise;
  2. `preSnap()` builds the world for the calls and runs the recognition checks;
  3. the QB may audible and the defense may check, alert or rotate;
  4. `simulatePlay` receives the settled `PreSnap`, never re-rolls it, and draws motion and the disguised look in the pre-snap frames.
- **Availability.** One unavailable-player set (injured or benched) is threaded into lineups and special units. Rotation thresholds live in the lineup filler.
- **Adjustments.** `game/adjust.ts` turns noisy observations into hypotheses, which become weight biases on calls. The game plan never changes.

**Tech Stack:** TypeScript monorepo (npm workspaces), Vitest, tsx, Vite, Playwright. Packages are as plan D left them (main `e06f78e`).

**Spec:** `docs/superpowers/specs/2026-12-01-people-and-game-sim-design.md`, mainly:
- §9: injuries, weather, home field
- §10.1–10.3: motion, disguise, QB read, audibles, pre-snap checks
- §10.2: fatigue, rotation, weather
- §11.1: today's results, predictability, weather
- §11.4: adjustments
- §12: viewer
- §14: acceptance 5

The owner's decisions of 2026-12-03 are below and are part of this plan's requirements.

## Owner decisions (2026-12-03), binding on this plan

1. **Home sites.** Every team has a home city, a country and an optional state, all of which can be entered by hand.
   - Every team chooses whether it plays in a dome.
   - Unlike the NFL, a team can be anywhere in the world.
   - Weather comes from many climate types with example cities; for example, Bergen, Norway is like Seattle.
   - A new league may default some cities to domes; users or the commissioner change that later (project 2's UI, but project 1's data must support it).
2. **Illegal motion is a foul.** A player in motion can commit it.
3. **The home crowd.** It also causes more delay-of-game fouls for the visitors, because the center can't hear the QB to snap the ball. A team's popularity (fan support) sets how many dedicated home fans are there, and so how loud it gets.
4. **Preseason games have a lower chance of injury.**
5. **Weather is not on the scoreboard.**
   - It shows when viewing the matchup: a pre-game matchup card.
   - It shows on the field: snow builds up on the field over the game, and rain is a visible rain effect on screen.
6. **Defensive audibles are required:** checks, alerts and rotations. A linebacker's pre-snap alert can produce a game-saving tackle. That matters.

## Global Constraints

- **§9:**
  - Injuries range from a few plays to season-ending. There are no deaths and no career-ending injuries.
  - Weather covers temperature, wind, rain, snow and dome, with realistic effects on throwing, kicking, footing and ball security.
  - Home field is a small composure and communication effect.
- **§10.1:** limited audibles, only when a mismatch is recognized. Owner decision 6 extends this to the defense.
- **§10.2:** every check records its participants, inputs, chance or margin, and outcome. New in-play checks use `w.log.add` with kind `'recognition'`; between-play decisions use the game's decision notes.
- **§10.4: no playbook or game-plan change during a game.**
  - Audibles and defensive checks pick only from this week's plan.
  - A defensive check keeps the front, so the personnel on the field can play it.
  - Adjustments only re-weight calls.
- **§11.4:**
  - Small changes between drives, larger ones at halftime.
  - The adjustments rating sets speed, correctness and number.
  - The head coach approves halftime changes.
  - Every change is logged.
- **§7.3:** traits never change a call or force a result. Condition modifiers are separate from traits and outside the trait cap of 8.
- **NFL rules where they apply; check the rulebook when unsure (owner's standing rule):**
  - Injury timeouts follow Rule 4-5, Articles 2–4 and the Notes; Task 10 summarises them.
  - Illegal motion and illegal shift each cost 5 yards from the previous spot. Confirm in the rulebook (Rule 7, Section 4) during Task 4 and ledger any difference.
- **§6:**
  - `@fgm/sim` stays pure and deterministic.
  - New random draws (pre-snap, injuries, home-site generation) use their own seeded streams, so existing leagues and plays keep their draws.
  - The viewer draws only. Its weather effects come from the record's `weather`.
- **Versions:** `ENGINE_VERSION` becomes `'d2'`. Recording `format` stays `2`, and new fields are optional.
- **Kept working:** `simulateScrimmage`, every plan A–D test, `runSeason`, and existing league seeds (the same teams, players and coaches; only the new fields are added).
- **Calibration belongs to plan E.** The only sanity bounds, each asserted in Task 13's probe over 20 games:

  | Measure | Bound |
  |---|---|
  | Injuries per game (both teams) | 0.5–8 |
  | Motion | 10–60% of scrimmage snaps |
  | QB audibles | 0.5–10% |
  | Defensive checks | 1–15% |
  | Disguise | 5–50% |

## Review Focus

1. **An injured QB, center, kicker, punter or long snapper mid-game.** Someone always fills the slot, preferring a player whose secondary positions include it. No player is used twice. The game finishes. Test in Task 10 (`every QB unavailable still yields a full game`).
2. **An injury after the two-minute warning.**
   - A scoring or change-of-possession down charges nothing.
   - An offense out of timeouts takes an excess timeout and the 10-second runoff, which the defense may decline.
   - A second excess timeout costs 5 yards.
   - The runoff never takes the clock below 0.
   Test in Task 10.
3. **Motion legality and picture.**
   - Only an off-the-line player moves, so seven stay on the line, and he never crosses the line of scrimmage.
   - No two players are within 1 yd at the snap.
   - The mover's route breaks relative to his post-motion side.
   - An illegal-motion flag on a play that also gains is offered to the defense to accept or decline.
   Test in Task 4.
4. **An audible or check to a call the players on the field can't run.**
   - A QB audible keeps the called play's personnel.
   - A defensive check keeps the front.
   - Both come only from the game plan.
   Test in Tasks 6 and 7.
5. **Home sites.**
   - A hand-entered city anywhere, with only a climate type, produces sensible weather: a southern-hemisphere site gets its own seasons.
   - A dome ignores the outside weather.
   - Snow in a 30 mph wind keeps the coach's field-goal estimate equal to the simulated make rate.
   Test in Tasks 1–3.

---

## File Structure

```
packages/people/src/
  types.ts                 MODIFY  add 'snow' to SITUATION_TAGS
  data/climates.ts         CREATE  CLIMATES catalog (types, example cities, seasonal model)
  data/locations.ts        CREATE  LOCATIONS catalog (city, state?, country, climate, hemisphere)
  team.ts                  MODIFY  Team.home: HomeSite, Team.fanSupport; defaults; setHome()
packages/sim/src/
  ratings.ts               MODIFY  RatingCtx.wind; CONDITION_MODS in effective()
  actors.ts                MODIFY  makeActor(tags); filler: unavailable, rotation, secondary fallback
  play.ts                  MODIFY  PlayInput.unavailable/presnap/wind/crowd; footing limits; pre-snap frames
  setup.ts                 MODIFY  protection miss, get-off, alerts, rotation
  ball.ts                  MODIFY  wind in throwScatter
  brains/qb.ts             MODIFY  read multipliers
  brains/routes.ts         MODIFY  no jam on the motion man
  brains/coverage.ts       MODIFY  alert effects on runRead, react and the play-action read
  special/kick.ts          MODIFY  wind; matching fgChance
  special/play.ts, units.ts MODIFY unavailable, wind
  books/call.ts            MODIFY  CallExtras / DefenseExtras
  presnap/                 CREATE  motion.ts, disguise.ts, recognize.ts, audible.ts, defense.ts, index.ts
  game/
    weather.ts             CREATE  Weather, weatherFor, conditionTags, windFor, goalChoice, weather call biases
    crowd.ts               CREATE  crowdNoise
    injury.ts              CREATE  exposures, injuryChance, rollSeverity, injuryTimeout
    adjust.ts              CREATE  observations, hypotheses, responses, benching
    penalties.ts           MODIFY  illegalMotion, illegalShift; crowd in preSnapFouls
    decide.ts              MODIFY  conditions ctx for kick estimates
    game.ts, season.ts     MODIFY  wiring
  recording.ts, game/pace.ts MODIFY PlayRecord.presnap; GapKind 'injury'
  constants.ts             MODIFY  ENGINE_VERSION 'd2'
packages/viewer/src/       MODIFY  matchup card, snow build-up, rain effect, injury card
packages/lab/src/commands/ MODIFY  --weather, --preseason, D2 stats
```

Tests sit next to their files. Single test: `npx vitest run <path>` from the repo root. Full suite: `npm test` (~120 s; close any Playwright browser first) and `npm run typecheck`.

---

### Task 1: Home sites, climates and fan support (`@fgm/people`)

**Files:**
- Create: `packages/people/src/data/climates.ts`, `packages/people/src/data/locations.ts`, `packages/people/src/home.test.ts`
- Modify: `packages/people/src/team.ts`, `packages/people/src/types.ts`, `packages/people/src/index.ts`

**Interfaces:**
- Produces:
  - `type ClimateId = 'marineWestCoast' | 'oceanic' | 'subpolarOceanic' | 'humidContinental' | 'coldContinental' | 'humidSubtropical' | 'mediterranean' | 'hotDesert' | 'semiArid' | 'tropicalSavanna' | 'tropicalRainforest' | 'highland'`
  - `interface Climate { id: ClimateId; name: string; examples: string[]; tempMean: number; tempSwing: number; precipCold: number; precipWarm: number; windMean: number }`. Temperatures are °F. `precip*` is the chance of rain or snow on a game day in the cold or warm half of the year.
  - `CLIMATES: Record<ClimateId, Climate>`
  - `interface HomeSite { city: string; state?: string; country: string; climate: ClimateId; hemisphere: 'N' | 'S'; dome: boolean }`
  - `LOCATIONS: (Omit<HomeSite, 'dome'> & { abbreviation: string })[]`
  - `Team.home: HomeSite` and `Team.fanSupport: number` (1..99).
  - `setHome(team: Team, site: Partial<HomeSite> & { city: string; country: string }): Team`. It returns a new team; when `climate` or `hemisphere` is missing, they come from a `LOCATIONS` match on city and country. It throws when there is no match and no climate is given.
  - `monthTemp(c: Climate, hemisphere: 'N' | 'S', month: number): number`, where month is 1–12.

**Climate catalog** (examples must include the listed cities; `tempSwing` is half the annual range):

| id | examples | tempMean | tempSwing | precipCold | precipWarm | windMean |
|---|---|---|---|---|---|---|
| marineWestCoast | Seattle, Portland, Vancouver, Bergen, Dublin | 52 | 13 | 0.55 | 0.20 | 9 |
| oceanic | London, Paris, Amsterdam, Melbourne, Auckland | 53 | 12 | 0.40 | 0.30 | 11 |
| subpolarOceanic | Reykjavik, Tórshavn | 41 | 10 | 0.50 | 0.40 | 15 |
| humidContinental | Chicago, Boston, New York, Toronto, Montreal, Detroit, Berlin | 50 | 23 | 0.30 | 0.30 | 11 |
| coldContinental | Minneapolis, Calgary, Helsinki, Oslo, Moscow | 42 | 28 | 0.30 | 0.30 | 10 |
| humidSubtropical | Atlanta, Dallas, Charlotte, Houston, Shanghai, Sydney | 65 | 16 | 0.25 | 0.30 | 8 |
| mediterranean | Los Angeles, San Diego, Oakland, Rome, Barcelona, Cape Town | 63 | 9 | 0.30 | 0.03 | 9 |
| hotDesert | Phoenix, Las Vegas, El Paso, Dubai | 74 | 18 | 0.08 | 0.05 | 7 |
| semiArid | Denver, Salt Lake City, Boise, Madrid | 52 | 22 | 0.15 | 0.15 | 9 |
| tropicalSavanna | Miami, Honolulu, São Paulo | 77 | 6 | 0.25 | 0.45 | 10 |
| tropicalRainforest | Singapore, Kuala Lumpur | 81 | 1 | 0.50 | 0.50 | 6 |
| highland | Mexico City, Bogotá | 62 | 5 | 0.10 | 0.50 | 7 |

- **Month temperature:** `monthTemp = tempMean − tempSwing·cos(2π·(m − c)/12)`. The coldest month `c` is 1 in the N hemisphere and 7 in the S. The cold half is the 6 months nearest `c`.
- **`LOCATIONS`** holds every existing `CITIES` entry with its US state or Canadian province, country and climate, plus about 30 international sites. Those include at least Bergen, London, Dublin, Paris, Berlin, Munich, Madrid, Barcelona, Rome, Mexico City, Monterrey, Tokyo, Seoul, Sydney, Melbourne, Auckland, São Paulo, Cape Town, Dubai, Singapore, Helsinki, Oslo, Stockholm, Reykjavik, Amsterdam and Vienna.
- **Generating teams:**
  - City picks are unchanged, so existing seeds keep their teams.
  - Each team's `home` comes from the `LOCATIONS` entry for its city.
  - `dome` defaults to true with probability 0.6 for `coldContinental`, `hotDesert` and `humidSubtropical` sites, and 0.15 otherwise.
  - `fanSupport` is `normal(60, 15)`, clamped to 1..99.
  - These come from a separate stream, `rng.fork('homes')`, or a seed derived from the league seed, so no existing draw moves.

- [ ] **Step 1: Write the failing tests** (`home.test.ts`):
  - `every generated team has a home site and fan support`: `generateLeague(seed 7)` teams each have a `home` whose `city` equals `team.city`, a valid `climate`, and `fanSupport` in 1..99.
  - `existing leagues keep their people`: the player and coach ids and ratings for seed 7 equal a snapshot taken before this change. Capture it with `git stash` or a JSON fixture written in this step from the current main.
  - `Bergen is like Seattle`: both map to `marineWestCoast`.
  - `southern seasons`: for `oceanic`, `monthTemp(c, 'S', 1)` > `monthTemp(c, 'N', 1)` by at least 15.
  - `setHome`:
    - with `{ city: 'Bergen', country: 'Norway', dome: true }` it fills in the climate and keeps `dome: true`;
    - with `{ city: 'Nowhere', country: 'Atlantis' }` and no climate it throws;
    - with an explicit climate it is accepted.
  - `some cities default to domes`: across seeds 1–10, at least one dome and at least one open stadium.

- [ ] **Step 2: Run them and see them fail.**

  Run: `npx vitest run packages/people/src/home.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement the catalogs, `Team.home`, `fanSupport`, `setHome` and `monthTemp`, and export them.**

- [ ] **Step 4: Run them and see them pass.**

  Run: `npx vitest run packages/people`. Expected: PASS.

- [ ] **Step 5: Commit.**

  Run `npm run typecheck` first. Message: `feat(people): home sites anywhere, with climate types, dome choice and fan support`.

---

### Task 2: Game weather and the condition modifiers

**Files:**
- Create: `packages/sim/src/game/weather.ts`, `packages/sim/src/game/weather.test.ts`
- Modify: `packages/people/src/types.ts`, `packages/sim/src/ratings.ts`, `packages/sim/src/ratings.test.ts`, `packages/sim/src/actors.ts`, `packages/sim/src/play.ts`, `packages/sim/src/special/play.ts`, `packages/sim/src/game/game.ts`

**Interfaces:**
- Consumes: `HomeSite`, `CLIMATES` and `monthTemp` (Task 1).
- Produces:
  - `interface Weather { roof: 'dome' | 'open'; tempF: number; windMph: number; windAngle: number; sky: 'clear' | 'cloudy' | 'rain' | 'snow'; intensity: number }`. `windAngle` is in radians, absolute; 0 blows toward x = 100. `intensity` is 0..1 for rain or snow, otherwise 0.
  - `weatherFor(site: HomeSite, week: number, rng: Rng, o?: { preseason?: boolean }): Weather`
  - `conditionTags(w: Weather): SituationTag[]`
  - `CONDITION_MODS`, from `ratings.ts`
  - `makeActor(…, tags: readonly SituationTag[] = [])`
  - `GameOptions.weather?: Weather`
  - `GameRecord.weather: Weather`
  - `GameRecord.site: HomeSite`

**Values:**
- **Calendar:** week 1 of the regular season is mid-September. Weeks 1–3 are Sep, 4–8 Oct, 9–12 Nov, 13–17 Dec, 18+ Jan. Preseason games fall in August. `week` defaults to 1, which closes deferred minor M10.
- **Temperature:** `normal(monthTemp, 7)`.
- **Precipitation** falls with probability `precipCold` or `precipWarm`. It is snow when the temperature is ≤ 34, else rain. `intensity` is uniform(0.2, 1).
- **Sky** when it isn't raining or snowing: cloudy with probability 0.4, else clear.
- **Wind:** `max(0, normal(windMean, 5))`; the angle is uniform.
- **Domes:** a dome gives `{ roof: 'dome', tempF: 70, windMph: 0, windAngle: 0, sky: 'clear', intensity: 0 }`, after drawing the same random numbers.
- **`conditionTags`:**
  - a dome gives `[]`;
  - ≤ 35 °F gives `coldWeather`; ≥ 85 °F gives `hotWeather`;
  - rain gives `rain` and snow gives `snow`;
  - wind ≥ 15 mph gives `wind`.
- **`CONDITION_MODS`,** summed over the tags present, after `traitAdjust` and before the clamp:

  | Tag | Modifiers |
  |---|---|
  | `rain` | hands −4, catchSecurity −4, ballSecurity −4, shortAccuracy −2, mediumAccuracy −3, deepAccuracy −4, kickAccuracy −3, puntAccuracy −3, agility −3, acceleration −2 |
  | `snow` | hands −3, catchSecurity −3, ballSecurity −3, mediumAccuracy −2, deepAccuracy −3, kickAccuracy −3, kickPower −3, puntPower −3, agility −4, acceleration −3, speed −2 |
  | `coldWeather` | hands −2, catchSecurity −2, ballSecurity −2, kickPower −3, puntPower −2 |
  | `road` | composure −2 |

- **Footing:** actor limits use the world's tags.
- **In the game:** `simulateGame` resolves `o.weather ?? weatherFor(T.home.home, o.week ?? 1, rng, { preseason })` once, before the toss. Every play and kick gets `[...conditionTags, ...(road ? ['road'] : [])]`.

- [ ] **Step 1: Write the failing tests:**
  - `weather.test.ts`:
    - `a dome is always 70 and still`.
    - `Buffalo in December is cold and sometimes snows`: 400 draws in week 15 have a mean of 25–40 °F and a snow share of 0.08–0.40.
    - `Miami never snows`.
    - `Sydney in December is warm`: the mean in week 15 is ≥ 65 °F.
    - `a hand-entered site works`: `{ city: 'Bergen', country: 'Norway', climate: 'marineWestCoast', hemisphere: 'N', dome: false }` in week 14 has a precipitation share ≥ 0.35.
    - `conditionTags` on `{ open, 30, 20, snow }` gives exactly `coldWeather`, `snow` and `wind`.
  - `ratings.test.ts`: `rain lowers hands by 4 but not speed`.

- [ ] **Step 2: Run them and see them fail.**

  Run: `npx vitest run packages/sim/src/game/weather.test.ts packages/sim/src/ratings.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement it.**

- [ ] **Step 4: Run them and see them pass.** Same command. Expected: PASS.

- [ ] **Step 5: Commit.**

  Message: `feat(sim): game weather from the home site's climate; condition modifiers through effective()`.

---

### Task 3: Wind and cold in kicks and throws; coaches account for the conditions

**Files:**
- Modify: `packages/sim/src/ratings.ts`, `packages/sim/src/special/kick.ts`, `packages/sim/src/special/kick.test.ts`, `packages/sim/src/special/play.ts`, `packages/sim/src/ball.ts`, `packages/sim/src/play.ts`, `packages/sim/src/game/decide.ts`, `packages/sim/src/game/clock.decide.test.ts`, `packages/sim/src/books/call.ts`, `packages/sim/src/books/call.test.ts`, `packages/sim/src/game/weather.ts`, `packages/sim/src/game/weather.test.ts`, `packages/sim/src/game/game.ts`

**Interfaces:**
- Produces:
  - `interface Wind { along: number; across: number }`, in mph relative to the team with the ball; `along > 0` is a tailwind.
  - `RatingCtx { tags; wind?: Wind }`
  - `windFor(w: Weather, attack: 1 | -1): Wind`, equal to `{ along: windMph·cos(angle)·attack, across: windMph·sin(angle)·attack }`.
  - `PlayInput.wind?` and `SpecialInput.wind?`.
  - `throwScatter(…, onRun = false, wind?: Wind)`.
  - `DecideInput.ctx?` and `FourthDownInput.ctx?`, default `{ tags: [] }`, used by every `fgRange` and `fgChance` call in `decide.ts`.
  - `interface CallExtras { alwaysShift?: number; familyBias?: Partial<Record<NonNullable<OffensePlay['family']>, number>> }`, the 8th parameter of `callOffensePlan`, default `{}`. `alwaysShift` applies in every situation. `familyBias` adds to a play's log-weight.
  - `weatherPassShift(w): number` and `weatherFamilyBias(w): CallExtras['familyBias']`.
  - `goalChoice(w: Weather, rng: Rng, wantsWindNow: boolean): 1 | -1`

**Values:**
- **Kicks** (onside and squib kicks ignore wind):
  - Distance: + `0.30·along` (FG), `0.45·along` (punt), `0.35·along` (kickoff).
  - Lateral mean: + `0.10·across` (FG) or `0.15·across` (punt and kickoff).
  - Lateral sd: + `0.04·|wind|`.
- **The estimate must match:** `fgRange` adds `0.30·along`. `fgChance` uses `phi((POST − μ)/s) − phi((−POST − μ)/s)`.
- **Throws:** the scatter sigma is × `1 + |wind|/40` for throws of 20+ yd, else × `1 + |wind|/100`.
- **Coaches:**
  - `weatherPassShift`: rain −4, snow −6, wind ≥ 20 another −5, dome 0.
  - `weatherFamilyBias`: wind ≥ 20 gives `{ vertical: −0.5 }`; snow gives `{ vertical: −0.3, screen: +0.2 }`.
- **Goal choice:**
  - Wind ≥ 10 mph:
    - Q1: the opening kicker chooses and takes the wind at its back.
    - Q3: `other(kickoffTo)` chooses the goal that puts the wind at its back in Q4.
  - Otherwise random.
  - Add the note "`<Team>` take the wind at their backs."

- [ ] **Step 1: Write the failing tests:**
  - `kick.test.ts`, `field-goal estimate matches the kick in wind and snow`: kicker 80/80; ctx tags `snow`, `coldWeather`, `wind`; wind `{ along: −20, across: 20 }`. Over 1,500 kicks each at 30, 40 and 48 yd, the make rate is within 0.05 of `fgChance`.
  - `kick.test.ts`, `a tailwind carries punts further`: `along +15` adds 5–9 yd over 400 punts.
  - `clock.decide.test.ts`, `no 60-yarder into a 30 mph wind`: opponent 43, tied, Q2 0:03, clock stopped, kickPower 95. `lastSecondFieldGoal` gives `'none'` with `along −30` and `'now'` with no wind.
  - `call.test.ts`, `rain and wind lower the pass rate everywhere`: 3rd and 8, `{ alwaysShift: −9 }`, the pass share falls 6–12 points over 2,000 calls.
  - `weather.test.ts`, `goalChoice takes the wind`.

- [ ] **Step 2: Run them and see them fail.** The listed files. Expected: FAIL on the new tests only.

- [ ] **Step 3: Implement it and wire `game.ts`.**
  - Every play and kick gets `wind: windFor(weather, dir(team with the ball))`.
  - Every decide input gets `ctx`.
  - Offensive calls get the weather extras.

- [ ] **Step 4: Run them and see them pass.**

  Run the same command plus `npx vitest run packages/sim/src/game`. Expected: PASS.

- [ ] **Step 5: Commit.**

  Message: `feat(sim): wind moves kicks and widens deep throws; coaches price the weather; teams take the wind`.

---

### Task 4: Motion, and illegal motion

**Files:**
- Create: `packages/sim/src/presnap/motion.ts`, `packages/sim/src/presnap/motion.test.ts`, `packages/sim/src/presnap/index.ts`
- Modify: `packages/sim/src/play.ts`, `packages/sim/src/brains/routes.ts`, `packages/sim/src/game/penalties.ts`, `packages/sim/src/game/penalties.test.ts`, `packages/sim/src/recording.ts`, `packages/sim/src/game/game.ts`

**Interfaces:**
- Produces:
  - `interface Motion { slot: string; kind: 'across' | 'in'; to: { x: number; y: number } }`, in local coordinates after any flip.
  - `chooseMotion(rng: Rng, play: OffensePlay, off: Alignment[], losY: number, motionPref: number, hurry: boolean): Motion | null`
  - `interface PreSnap { motion: Motion | null; shown: Shell | null; read: { ok: boolean; margin: number } | null; protectionMiss: string | null; audible: { from: string; to: string } | null; defense: DefensePreSnap | null }`. Tasks 5–7 fill in the later fields; leave them `null` for now. `DefensePreSnap` is defined in Task 7; until then it is `unknown`.
  - `PlayInput.presnap?: PreSnap`
  - `PlayRecord.presnap?: { motion?: number; disguised?: boolean; audible?: { from: string; to: string }; protectionMiss?: boolean; defCheck?: { from: string; to: string }; alert?: { player: number; kind: 'run' | 'pass' | 'screen'; correct: boolean }; rotation?: boolean }`. `motion` and `alert.player` are actor indexes.
  - `Foul` gains `'illegalMotion' | 'illegalShift'`, each `{ yards: 5, spot: 'previous', autoFirst: false, lossOfDown: false, deadBall: false }`.

**Rules:**
- **Chance:** motion happens with chance `0.15 + 0.45·motionPref/100`, and never in the hurry-up.
- **The mover:**
  - an eligible receiver or back aligned off the line (x ≤ −0.9);
  - not the run carrier, not the play-action fake back, not a screen target;
  - on a pass play, one with a route.
- **Kinds:**
  - `'across'` (pass plays only) goes to `y' = losY − 0.6·(y − losY)`.
  - `'in'` reduces `|y − losY|` by 4–7 yd, but never to within 3 yd of the ball.
  - Reject a kind if `to` is within 1.2 yd of another offensive spot; try the other kind, then give up.
- **In the world:**
  - The mover's alignment is `to`, and ranks and the defense's alignment use the post-motion offense.
  - Pre-snap frames last 2.2 s instead of 1.2.
  - The mover runs from his formation spot to `to` between −1.8 and −0.15 s, eased.
  - Defenders interpolate from their alignment against the pre-motion offense to their snap alignment, in a `preSnapPose(w, t)` helper.
  - The mover has `mem.motion = true`, and `routes.ts` skips the press jam for him.
  - `w.shared.motionTell` is `'man'` when the defender man-covering the mover moved ≥ 6 yd laterally, else `'zone'`.
- **Illegal motion (owner decision 2):**
  - On a play with motion, a live-ball foul check is drawn from the flag stream: `foulCheck(w, 'illegalMotion', mover, 0.012)`. In NFL terms, the mover is moving toward the line at the snap.
  - Separately, `foulCheck(w, 'illegalShift', mover, 0.004)` covers the offense not being set for a second.
  - Both are enforced through the existing `enforce` and `chooseAcceptance` path: 5 yards from the previous spot, and the defense may decline.
  - Confirm the yardage and spot in the rulebook (Rule 7, Section 4) and ledger any difference.
- **In the game:**
  - `chooseMotion` uses the OC's `preferences.motion`, `hurry = lastTempo[off] === 'hurry'`, and a `presnapRng` stream: `createRng(o.seed).fork('presnap')`, or a distinct seed if `Rng` has no `fork`.
  - Record `presnap.motion`.

- [ ] **Step 1: Write the failing tests:**
  - `motion.test.ts`:
    - `only off-the-line players move, never past the line` (300 plays, motionPref 100).
    - `seven stay on the line`.
    - `no one overlaps at the snap`.
    - `the mover moves in the pre-snap frames`: ≥ 3 yd, and `frames[0].t ≤ −2.1`.
    - `an across-motion receiver breaks to his new side`.
    - `hurry-up never motions`.
  - `penalties.test.ts`:
    - `illegal motion costs 5 from the previous spot`: `enforce` on 2nd and 6 at own 30 with a 12-yd gain and an illegalMotion flag gives an accept of 2nd and 11 at own 25 and a decline of the gain.
    - `illegal motion only happens with motion`: no `illegalMotion` flag in 200 plays without motion; at least one in 3,000 plays with motion and a mover of discipline 30.

- [ ] **Step 2: Run them and see them fail.** The listed files. Expected: FAIL.

- [ ] **Step 3: Implement it.** If the across-motion route test shows that `prepareRoutes` fixed the route's side from the formation spot, fix the side to the sign of the post-motion `y − losY` and ledger it.

- [ ] **Step 4: Run them and see them pass.**

  Run the listed files plus `npx vitest run packages/sim/src/play.test.ts packages/sim/src/library.smoke.test.ts`. Expected: PASS.

- [ ] **Step 5: Commit.**

  Message: `feat(sim): pre-snap motion, defenders adjust, and illegal motion or shift fouls`.

---

### Task 5: Disguise and the offense's pre-snap recognition

**Files:**
- Create: `packages/sim/src/presnap/disguise.ts`, `packages/sim/src/presnap/recognize.ts`, `packages/sim/src/presnap/recognize.test.ts`
- Modify: `packages/sim/src/presnap/index.ts`, `packages/sim/src/play.ts`, `packages/sim/src/setup.ts`, `packages/sim/src/brains/qb.ts`, `packages/sim/src/game/game.ts`

**Interfaces:**
- Produces:
  - `shownShell(call): Shell | null`
  - `disguiseChance(dc: Coach, call, front): number`
  - `coverageRead(rng, qb, dbs, dc, disguised, tell): { ok; margin }`
  - `protectionId(rng, center, qb, lbs, dc, call, disguised): boolean`
  - `boxCount(w: World): number`
  - `preSnap(i: PlayInput, o: { motion; disguise: boolean; dc: Coach; oc: Coach; seed: number; plan?: …; scout?: … }): PreSnap`. It builds the world for the calls and runs the checks; Tasks 6–7 add the audible and the defensive steps.

**Values:**
- **Shown shells:**

  | True shell | Shown as |
  |---|---|
  | c1 | c2 |
  | c3 | c2 |
  | c2 | c1 |
  | c4 | c2 |
  | c6 | c2 |
  | c2man | c1 |
  | tampa2 | c1 |
  | c0 | c2 |

  `null` when no DB would stand 2+ yd from his true spot.
- **`disguiseChance`:** `clamp(0.10 + 0.40·playcalling/100 + (pressure ? 0.10 : 0), 0, 0.6)`, and 0 in a goal-line front.
- **Disguised DBs:** they stand at the shown alignment before the snap. At the snap they start there, clamped to at most 8 yd from their true spot, and their brains carry them to their real assignments.
- **`coverageRead`:**
  - margin `opposed(rng, qbSkill + (tell === 'man' ? 10 : tell === 'zone' ? 5 : 0), hide, 10)`;
  - `qbSkill = (awareness + fieldVision)/2`;
  - `hide` is `35` undisguised, otherwise 0.7 × the DBs' mean awareness + 0.3 × the DC's playcalling;
  - the read is ok when the margin ≥ 0.
- **QB effect** (`w.shared.readMul` and `noiseMul`, applied in `qb.ts` to `readDuration` and the `perceivedOpen` noise):

  | Read | readMul | noiseMul |
  |---|---|---|
  | ok | 0.85 | 0.85 |
  | failed, disguised | 1.25 | 1.30 |
  | failed, not disguised | 1 | 1 |

- **`protectionId`:**
  - Only for calls with blitzers.
  - Identified when `opposed(rng, (C.awareness + QB.awareness)/2, 0.5·dc.playcalling + 0.5·mean(LB awareness) + (disguised ? 10 : 0), 10) ≥ 0`.
  - On a miss, `protectionMiss` is the last blitzer, who is left out of `protectionRules`' rushers.
- **Logging:** every check is logged as kind `'recognition'`. `simulatePlay` reproduces the `PreSnap` results and never re-rolls them.
- **`boxCount`:** defenders with x ≤ 8 and `|y − losY|` ≤ 4 + half the width between the widest blockers on the line.

- [ ] **Step 1: Write the failing tests** (`recognize.test.ts`):
  - `a sharp QB reads an undisguised shell almost always` (≥ 0.9).
  - `disguise fools average QBs more often`: disguised < 0.45, undisguised ≥ 0.8.
  - `a man tell helps the read`: +0.1 or more.
  - `a protection miss leaves a blitzer free`.
  - `disguised DBs start from the shown spot`.
  - `QB fooled reads slower`.

- [ ] **Step 2: Run them and see them fail.** Expected: FAIL.

- [ ] **Step 3: Implement it.** Wire `game.ts`: disguise choice, then `preSnap`, then `simulatePlay({ presnap })`. Record `disguised` and `protectionMiss`.

- [ ] **Step 4: Run them and see them pass.**

  Run the test file plus `npx vitest run packages/sim/src`. Expected: PASS.

- [ ] **Step 5: Commit.**

  Message: `feat(sim): defensive disguise, QB coverage read and protection ID before the snap`.

---

### Task 6: QB audibles

**Files:**
- Create: `packages/sim/src/presnap/audible.ts`, `packages/sim/src/presnap/audible.test.ts`
- Modify: `packages/sim/src/presnap/index.ts`, `packages/sim/src/game/game.ts`

**Interfaces:**
- Produces:
  - `audibleRule(look): 'toPass' | 'toQuick' | 'toRun' | null`
  - `audiblePlay(rng, rule, from, plan, lib, oc, sit): OffensePlay | null`
  - `audibleFreedom(oc: Coach, qb: Actor, crowd: number): number`. `crowd` is 0 until Task 8 supplies it.

**Rules:**
- **What the QB believes:**
  - the box he counts (always seen);
  - pressure only when `read.ok` and the call has blitzers;
  - the true shell when `read.ok`, else `shown ?? true`.
- **The rules, first match wins:**
  1. `toPass`: a run against `box ≥ blockers + 2`.
  2. `toQuick`: a pass that isn't quick or screen, with believed pressure and believed rushers > protectors.
  3. `toRun`: a pass on 1st or 2nd down against a box ≤ 5, outside the two-minute drill.
- **Candidates:**
  - Plan plays with the called play's personnel and the target kind: `toPass` takes quick; `toQuick` takes quick or screen; `toRun` takes any run.
  - Preference: the same formation and fitting `sit.primary`, then the same formation, then the same personnel and fitting, then the same personnel. Pick by `exp(tasteScore)`.
- **Freedom:** `clamp((0.4·oc.flexibility + 0.6·qb.awareness)/100 · (1 − 0.4·crowd), 0.05, 0.9)`.
- **One audible per snap:**
  - Re-run `preSnap` for the new play with the same seed, and no second audible.
  - Drop the motion if the new play's mover isn't eligible.
- **In the game:**
  - The new play is simulated, recorded and counted in usage.
  - The summary gets `Audible: <QB> checks from <from> to <to>.`

- [ ] **Step 1: Write the failing tests:**
  - `run into an eight-man box checks to a quick pass`.
  - `an audible keeps the personnel and the plan` (500 pairs).
  - `no audible without a mismatch`.
  - `an unrecognised blitz is not audibled`.
  - `freedom grows with flexibility and awareness`.
  - `games show audibles` (3 games).

- [ ] **Step 2: Run them and see them fail.** Expected: FAIL.

- [ ] **Step 3: Implement it.**

- [ ] **Step 4: Run them and see them pass.** Expected: PASS.

- [ ] **Step 5: Commit.**

  Message: `feat(sim): limited QB audibles to game-plan plays on recognised mismatches`.

---

### Task 7: Defensive checks, alerts and rotations (owner decision 6)

**Files:**
- Create: `packages/sim/src/presnap/defense.ts`, `packages/sim/src/presnap/defense.test.ts`
- Modify: `packages/sim/src/presnap/index.ts`, `packages/sim/src/setup.ts`, `packages/sim/src/brains/coverage.ts`, `packages/sim/src/game/game.ts`

**Interfaces:**
- Consumes: `PreSnap`, `boxCount`, `motionTell` and `OpponentScout` (the opponent's scouted tendencies, as `runSeason` builds them).
- Produces:
  - `type Tendency = Record<string /*formationId*/, { run: number; pass: number; screen: number }>`. It counts this game's calls by formation, per offense, and is kept in `game.ts`.
  - `signalCaller(defenders: Actor[], front: Front): Actor`: the LB-role defender with the highest awareness, else the S with the highest awareness.
  - `defensiveCheckRule(look: { play formation family; personnel; box; boxBlockers; call; motion: Motion | null; sit }): 'toRun' | 'toZone' | null`
  - `defensiveCheck(rng, rule, from: DefenseCall, plan: GamePlan, lib, dc, sit): DefenseCall | null`
  - `alertFor(rng, caller: Actor, dc: Coach, formationId: string, tendency: Tendency, scout: OpponentScout | null, sit: Situation): 'run' | 'pass' | 'screen' | null`
  - `rotationFor(call: DefenseCall, motion: Motion | null, losY: number): DefenseCall['rotate'] | null`
  - `interface DefensePreSnap { check: { from: string; to: string } | null; alert: { player: string; kind: 'run' | 'pass' | 'screen' } | null; rotation: DefenseCall['rotate'] | null }`

**Rules:**
- **Checks** (the signal caller changes the call; first match wins):
  - `toRun`: the offense shows heavy personnel (`13`, `21`, `22`, `23`) or `boxBlockers ≥ box + 1`, and the call's `stops` lack `run`.
  - `toZone`: a man call (`c0`, `c1`, `c2man`) against a `trips`, `bunch` or `empty` formation, or against an `across` motion.
  - Candidates are plan calls with **the same `frontId`**, so the personnel on the field can play them. `toRun` wants `stops` including `run`; `toZone` wants the `zone` tag. Prefer ones fitting `sit.def`, and pick by `exp(tasteScore)`.
  - Freedom: `clamp((0.4·dc.flexibility + 0.6·caller.awareness)/100, 0.05, 0.9)`.
  - At most one check per snap. It happens after the QB's audible decision and sees the final offensive play's look. When it fires, `preSnap` re-runs with the new call (same seed), and the QB's read and protection ID are re-run against it.
- **Alerts** (a film-study call-out; the game-saving tackle):
  - The caller estimates `share(kind)` for the shown formation:
    - this game's tendency for that formation, blended with the scouted prior `(passRate, screenRate)` at weight `n/(n + 6)`;
    - plus noise `normal(0, 0.15·(1 − playRecognition/100)·(1 − dc.ratings.scouting/200))`.
  - He alerts the kind with the largest perceived share when it ≥ `0.75 − 0.15·(playRecognition − 50)/50`. No alert otherwise.
  - Effect on all defenders, when the alert is correct (it matches the actual play kind, with play-action counting as `pass`):

    | Alert | Effect |
    |---|---|
    | run | `runRead −0.35 s` |
    | pass | `react −0.05 s`, and play-action read +10 |
    | screen | `react −0.08 s` and `runRead −0.2 s` |

  - When it is wrong: a run alert gives `runRead +0.25 s` and `biteUntil +0.2 s` on play-action; a pass or screen alert gives `runRead +0.2 s`.
  - It is logged as a `'recognition'` check.
- **Rotations:** on an `across` motion with the call's shell `c1` or `c3`, the safeties spin toward the motion. `rotate` is `'strong'` if the motion moved the formation's strength to the mover's new side, else `'weak'`. Apply it unless the call already rotates.
- **In the game:**
  - Update `Tendency` after each scrimmage play.
  - The summary gets `Defensive check: <from> to <to>.` and/or `<caller> alerts <kind>.`
  - Record `presnap.defCheck`, `alert` (with `correct`) and `rotation`.
  - The call that is actually played counts in usage.

- [ ] **Step 1: Write the failing tests** (`defense.test.ts`):
  - `a heavy look checks a nickel coverage to a run call in the same front`: the result's `frontId` equals the original, its `stops` include `run`, and it is in the plan.
  - `man against bunch checks to zone`.
  - `a check never changes the front` (500 random pairs from a real week-1 defensive plan).
  - `a predictable offense draws an alert`: tendency `{ F: { run: 9, pass: 1, screen: 0 } }`, caller playRecognition 85, gives `run` in ≥ 0.8 of 500 seeds. With tendency 5/5, an alert in ≤ 0.15.
  - `a correct run alert gets the linebackers there sooner`: in a world built for an inside-zone run with an alert `run`, every LB's `runRead` is 0.35 lower than without the alert (same seed). A wrong `pass` alert makes it 0.2 higher.
  - `motion across spins single-high safeties`: c3 with an across motion gives `rotationFor` non-null; c2 gives null.
  - `games show defensive checks and alerts`: across 3 games, at least one summary with `Defensive check:` and one with `alerts`.

- [ ] **Step 2: Run them and see them fail.**

  Run: `npx vitest run packages/sim/src/presnap/defense.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement it.**

- [ ] **Step 4: Run them and see them pass.**

  Run the same command plus `npx vitest run packages/sim/src/presnap`. Expected: PASS.

- [ ] **Step 5: Commit.**

  Message: `feat(sim): defensive checks, film-study alerts and motion rotations before the snap`.

---

### Task 8: The home crowd (owner decision 3)

**Files:**
- Create: `packages/sim/src/game/crowd.ts`, `packages/sim/src/game/crowd.test.ts`
- Modify: `packages/sim/src/game/penalties.ts`, `packages/sim/src/game/penalties.test.ts`, `packages/sim/src/play.ts`, `packages/sim/src/setup.ts`, `packages/sim/src/game/game.ts`

**Interfaces:**
- Consumes: `Team.fanSupport` and `HomeSite.dome` (Task 1); `audibleFreedom` (Task 6).
- Produces:
  - `crowdNoise(home: Team, s: GameState, offense: Side): number`, in 0..1.
  - `PlayInput.crowd?`
  - The `preSnapFouls` ctx gains `crowd?: number`, which replaces `road`.

**Values:**
- **`crowdNoise`:**
  - 0 for the home offense.
  - For the road offense: `(0.30 + 0.50·fanSupport/100) · (dome ? 1.25 : 1)`, plus 0.2 in Q4 or later when `|margin| ≤ 8`, capped at 1.
  - A playoff game adds 0.1.
- **False start:** × `1 + 0.8·crowd`.
- **Delay of game:** × `1 + 1.0·crowd`. The center can't hear the cadence. Tempo still doubles it.
- **Rusher get-off:** `0.12 − 0.04·crowd`.
- **Audible freedom:** × `(1 − 0.4·crowd)`. Defensive checks aren't affected, because the crowd is quiet when its own team's offense is on the field.
- **Composure:** the `road` tag gives −2 (Task 2).

- [ ] **Step 1: Write the failing tests:**
  - `crowd.test.ts`:
    - `more fans, more noise`: fanSupport 90 > 30.
    - The home offense gets 0.
    - A dome is louder.
    - A close Q4 adds 0.2, and the result is capped at 1.
  - `penalties.test.ts`:
    - `crowd noise raises false starts`: 1.5–2.1× at crowd 1.
    - `crowd noise raises delay of game`: 1.7–2.3× at crowd 1 (20,000 draws each).
  - `play.test.ts`: `the home rush gets off faster against a road offense`: 0.08 at crowd 1.

- [ ] **Step 2: Run them and see them fail.** Expected: FAIL.

- [ ] **Step 3: Implement it.**

- [ ] **Step 4: Run them and see them pass.** Expected: PASS.

- [ ] **Step 5: Commit.**

  Message: `feat(sim): crowd noise from fan support: road false starts and delays, home rush get-off, harder audibles`.

---

### Task 9: In-game rotation

**Files:**
- Modify: `packages/sim/src/actors.ts`, `packages/sim/src/actors.test.ts`, `packages/sim/src/play.ts`, `packages/sim/src/game/game.ts`, `packages/sim/src/game/game.test.ts`

**Interfaces:**
- Produces:
  - `ROTATE_AT: Record<Position, number>`
  - `offenseLineup(…, unavailable: ReadonlySet<string> = new Set())`, and the same on `defenseLineup`.
  - `PlayInput.unavailable?`
  - `GameRecord.box.snaps: Record<string, number>`

**Values:**
- **`ROTATE_AT`:**

  | Position | Rotates at fatigue |
  |---|---|
  | IDL | 0.35 |
  | EDGE | 0.40 |
  | RB | 0.40 |
  | FB | 0.50 |
  | LB | 0.55 |
  | WR | 0.55 |
  | TE | 0.55 |
  | CB | 0.65 |
  | S | 0.70 |
  | QB, OT, OG, C, K, P, LS | 0.95 |

- **Filler:**
  - Skip unavailable and already-used players.
  - The first on the list starts. When he is at or above the threshold, take the next player whose `overall(pos)` ≥ the starter's − 12 and who is below the threshold. Otherwise keep the starter.
  - The `TIRED` 0.85 rule stays.
- **Fallback:** players with the position as a secondary first, by `overall(pos)`; then everyone; ties by id.
- **Recovery:**
  - Players not on the field for a play lose 0.05 fatigue (floor 0).
  - Halftime: × 0.25.
  - The drive-change × 0.6 stays.
- **Heat:** `hotWeather` makes `fatigueGain` × 1.15.

- [ ] **Step 1: Write the failing tests:**
  - `a tired defensive tackle comes out for a close backup`, but not for one 20 points worse.
  - `the quarterback stays in at 0.9`.
  - `an empty depth list prefers a player with the position as a secondary`.
  - `rotation spreads defensive line snaps but not quarterback snaps` (3 games): the top IDL plays 50–90% and the top QB 100%.

- [ ] **Step 2: Run them and see them fail.** Expected: FAIL.

- [ ] **Step 3: Implement it.**

- [ ] **Step 4: Run them and see them pass.** Expected: PASS.

- [ ] **Step 5: Commit.**

  Message: `feat(sim): coaches rotate tired linemen, backs and receivers; sideline recovery; snap counts`.

---

### Task 10: Injuries in a game, lower in the preseason (owner decision 4)

**Files:**
- Create: `packages/sim/src/game/injury.ts`, `packages/sim/src/game/injury.test.ts`
- Modify: `packages/sim/src/special/play.ts`, `packages/sim/src/special/units.ts`, `packages/sim/src/game/pace.ts`, `packages/sim/src/game/game.ts`, `packages/sim/src/game/game.test.ts`

**Interfaces:**
- Produces:
  - `type Severity = { kind: 'plays'; plays: number } | { kind: 'game' } | { kind: 'weeks'; weeks: number } | { kind: 'season' }`
  - `interface Injury { playerId; side; name; part; severity; playIndex }`
  - `exposures(r)`
  - `injuryChance(a, weight, ctx, o: { preseason?: boolean } = {}): number`
  - `rollSeverity(rng)`
  - `injuryTimeout(s, injured, o: { exempt; excessUsed }): { state; charged: 'none' | 'timeout' | 'excess'; runoff; penaltyYards }`
  - `PRESEASON_INJURY = 0.4`
  - `GameOptions.preseason?: boolean`
  - `GameOptions.unavailable?: string[]`
  - `GameRecord.injuries: Injury[]`
  - `SpecialInput.unavailable?`
  - `GapKind 'injury'`: a 2.5 s card.

**Values:**
- **Exposure weights:**
  - carrier at a tackle, sack or out-of-bounds hit: 1.0;
  - tacklers: 0.6;
  - actors in `passBlock`, `runBlock` or `shed` checks: 0.25;
  - everyone else on the field: 0.08;
  - kicks follow the same rules, with returner = carrier.
- **Chance:** `0.0035 · weight · clamp((100 − durability)/35, 0.3, 2.5) · (1 + 0.5·fatigue) · (preseason ? PRESEASON_INJURY : 1)`. It is drawn from a game-level injury stream, so injuries never change a play.
- **Severity:**

  | Share | Severity | Body parts |
  |---|---|---|
  | 40% | `plays`, 2–8 plays | ankle, hand, shoulder, cramps |
  | 25% | `game` | ankle, hamstring, shoulder, knee, concussion |
  | 30% | `weeks`, `1 + floor(u²·6)` | ankle sprain, hamstring, knee sprain, shoulder, concussion, ribs |
  | 5% | `season` | torn ACL, broken leg, Achilles |

  Nothing is career-ending.
- **Unavailable:** a `plays` injury until that many scrimmage records have passed; `game`, `weeks` and `season` for the rest of the game; plus `GameOptions.unavailable`. `specialist()` and the pre-snap foul lineups respect it.
- **Marker** (gap `'injury'`): `Injury: <name> (<pos>, <team>), <part>: <questionable to return | out for the game | expected out N week(s) | out for the season>.`
- **Clock: NFL Rule 4-5, Articles 2–4 and Notes 1–3, checked in the rulebook:**
  - **Before the two-minute warning:** the clock runs as if there were no injury timeout.
  - **After it:**
    - `exempt` (the down had a change of possession, touchdown, safety, successful FG, free kick or try, or the injury came from an opponent's accepted foul): nothing is charged.
    - Otherwise a timeout is charged if the team has one (`running: false`).
    - Otherwise it is an excess timeout:
      - The clock stops.
      - When it's the offense's and the clock was running, a 10-second runoff, which the defense takes unless it trails. A runoff that reaches 0 ends the period.
      - From the second excess timeout in a half, 5 yards from the succeeding spot as well.
    - Injuries on both teams in one down are each handled.

- [ ] **Step 1: Write the failing tests:**
  - `injury.test.ts`:
    - `fragile and tired players get hurt more` (3×).
    - `preseason games injure less`: `injuryChance(…, { preseason: true })` equals 0.4× the regular chance.
    - `severity shares` (±2.5 points).
    - `before the two-minute warning an injury costs nothing`.
    - `after the warning a team with a timeout is charged one`.
    - `no timeout charged on a scoring or turnover down`.
    - `an offense out of timeouts takes the 10-second runoff`, plus 5 yd on the second excess timeout, and no runoff when the defense trails.
  - `game.test.ts`:
    - `injured players do not come back early` (10 games).
    - `every QB unavailable still yields a full game`.
    - `preseason games have fewer injuries`: 20 preseason vs 20 regular games (same seeds) total fewer injuries.

- [ ] **Step 2: Run them and see them fail.** Expected: FAIL.

- [ ] **Step 3: Implement it.**

- [ ] **Step 4: Run them and see them pass.**

  Run the test files plus `npx vitest run packages/sim/src/game`. Expected: PASS.

- [ ] **Step 5: Commit.**

  Message: `feat(sim): in-game injuries with NFL injury-timeout rules, fewer in the preseason; backups fill in`.

---

### Task 11: Injuries across a season

**Files:** Modify `packages/sim/src/game/season.ts` and `packages/sim/src/game/season.test.ts`.

**Interfaces:**
- `SeasonResult.injuries: (Injury & { teamId; week })[]`
- `runSeason` passes `unavailable` for every game.
- `runSeason({ …, preseasonWeeks?: number })`, default 0. These are weeks played before week 1 with `preseason: true`. Their records are not counted in standings, but their injuries carry into the season.

**Rules:**
- **Carrying injuries:** `Map<playerId, weeksLeft>`. A `weeks` injury sets `weeksLeft = weeks`, and a `season` injury sets 99.
- **Each game:** the unavailable players are those with `weeksLeft > 0`.
- **After each week:** decrement every entry.

- [ ] **Step 1: Write the failing tests:**
  - `a player out for weeks misses those weeks`: 6 weeks.
  - `preseason injuries carry into week 1, and preseason results are not in the standings`: `preseasonWeeks: 2`; records sum to 6 games per team.

- [ ] **Step 2: Run them and see them fail.** Expected: FAIL.

- [ ] **Step 3: Implement it.**

- [ ] **Step 4: Run them and see them pass.** Expected: PASS.

- [ ] **Step 5: Commit.**

  Message: `feat(sim): injuries carry week to week; preseason weeks`.

---

### Task 12: Between-drive and halftime adjustments (§11.4)

**Files:**
- Create: `packages/sim/src/game/adjust.ts`, `packages/sim/src/game/adjust.test.ts`
- Modify: `packages/sim/src/books/call.ts`, `packages/sim/src/books/call.test.ts`, `packages/sim/src/game/game.ts`

**Interfaces:**
- Consumes: `CallExtras` (Task 3) and the unavailable set (Task 9).
- Produces:
  - `interface DefenseExtras { blitzShift?: number; manShift?: number; stopsBias?: Partial<Record<NonNullable<DefenseCall['stops']>[number], number>> }`, the 7th parameter of `callDefensePlan`.
  - `interface Obs { offense: Side; play: OffensePlay; call: DefenseCall; gain: number; success: boolean; sack: boolean; completion: boolean; passYards: number; losers: string[] }`. `losers` are the OL slots with a `passBlock` check of `ok: false`.
  - `type HypothesisKind = 'olLosing' | 'runStalled' | 'passStalled' | 'sittingShort' | 'blitzHurting' | 'runGashed' | 'beatenDeep' | 'pressureWorks' | 'manBeaten' | 'quickGame'`
  - `interface Hypothesis { kind; unit: 'offense' | 'defense'; side: Side; slot?: string; note: string; weight: number }`
  - `adjust(rng, obs, o: { side; unit; coach; hc; window: 'drive' | 'half'; active }): { active; added; dropped; vetoed }`
  - `extrasFor(active): { offense: CallExtras; defense: DefenseExtras }`
  - `benchFor(obs, team, side, unavailable): string | null`

**Hypotheses:**

| Kind | Unit | Condition (perceived) | Response |
|---|---|---|---|
| `olLosing` (slot) | offense | one slot in `losers` ≥ 3 | familyBias `{ max: +0.6, quick: +0.4, vertical: −0.4 }` |
| `runStalled` | offense | runs average < 3.0 | alwaysShift +6 |
| `passStalled` | offense | pass success < 0.30 | alwaysShift −6 |
| `sittingShort` | offense | quick success < 0.35 | `{ vertical: +0.5, playAction: +0.3 }` |
| `blitzHurting` | offense | sacks vs pressure ≥ 2 | `{ screen: +0.5, quick: +0.4 }` |
| `runGashed` | defense | opponent runs average ≥ 5.5 | stopsBias `{ run: +0.6 }` |
| `beatenDeep` | defense | opponent 20+ yd completions ≥ 2 | `{ deep: +0.6 }`, blitzShift −0.05 |
| `pressureWorks` | defense | sacks on own pressure ≥ 2 | blitzShift +0.08 |
| `manBeaten` | defense | opponent pass success vs own man ≥ 0.6 | manShift −0.2 |
| `quickGame` | defense | opponent quick success ≥ 0.6 | `{ quick: +0.5 }` |

**How a coach sees and decides:**
- **Accuracy:** a metric is perceived as true + `normal(0, (1 − adjustments/100)·scale)`. The scale is 3 yd for averages, 0.25 for rates and 1.5 for counts.
- **Speed:** a hypothesis needs `minSample = round(10 − adjustments/16)` relevant plays.
- **Number:**
  - Between drives, at most 1 new hypothesis (the largest exceedance), at weight 0.5.
  - At halftime, up to `1 + floor(adjustments/35)` (max 3) at weight 1; the half's drive-level ones are re-checked and raised to 1.
  - A hypothesis whose perceived condition fails in a later window is dropped.
- **Head-coach approval at halftime:** `0.55 + 0.45·hc.flexibility/100`. Vetoes are logged.
- **Benching (halftime only):** an OL starter with ≥ 4 `losers` entries in the half is benched when the next available player on the slot's list has `overall` ≥ his − 4. Benched players join the unavailable set. Note: "`<Team>` bench `<name>` (`<slot>`) for poor play."
- **Wiring:**
  - Observations are collected per scrimmage play.
  - `adjust` runs for both units of both teams on every change of possession and at halftime.
  - The extras are summed with the weather extras.
  - Every added, dropped or vetoed hypothesis is a decision note of `kind: 'adjustment'`.

- [ ] **Step 1: Write the failing tests:**
  - `adjust.test.ts`:
    - `a sharp coach finds a losing tackle at halftime`: ≥ 90% at rating 90, lower at 20, with more false hypotheses.
    - `between drives adds at most one`.
    - `halftime count follows the rating`: ≤ 1 at 30, ≤ 2 at 40, ≤ 3 at 99.
    - `a stubborn head coach vetoes more`.
    - `not enough plays, no hypothesis`.
    - `bench a struggling tackle only for a close backup`.
  - `call.test.ts`: `familyBias tilts the call`, and `stopsBias` likewise.
  - `game.test.ts`: `games log adjustments` (3 games), and every call is in its plan.

- [ ] **Step 2: Run them and see them fail.** Expected: FAIL.

- [ ] **Step 3: Implement it.**

- [ ] **Step 4: Run them and see them pass.** Expected: PASS.

- [ ] **Step 5: Commit.**

  Message: `feat(sim): coaches adjust between drives and at halftime from noisy observations (spec 11.4)`.

---

### Task 13: Version, viewer weather and matchup card, lab, demo (owner decision 5)

**Files:**
- Modify: `packages/sim/src/constants.ts`
- Modify in `packages/viewer/src/`: `timeline.ts`, `timeline.test.ts`, `draw.ts`, `main.ts`, plus `packages/viewer/index.html`
- Modify: `packages/lab/src/commands/*`, `packages/sim/src/game/game.test.ts`

**Interfaces:**
- Produces:
  - `ENGINE_VERSION = 'd2'`
  - `matchupText(rec: GameRecord): string[]`, from `timeline.ts`. Its lines are:
    - "`<Away city nickname>` at `<Home city nickname>`";
    - "`<city>`, `<state or country>`" (state when present, then the country if it isn't the USA);
    - the weather: "Indoors (dome)", or "`28°F` · snow, heavy · wind 18 mph", where the sky part appears only for rain or snow and is labelled light when intensity < 0.5, else heavy, and the wind part only when it is ≥ 5 mph.
  - `snowCover(rec: GameRecord, t: number): number`, in 0..1. It is 0 unless the sky is snow; then `min(0.85, intensity · elapsedGameMinutes/60 · 1.3)`, where the elapsed game minutes come from the record at broadcast time t (quarter and clock).
  - `rainLevel(rec: GameRecord): number`: `intensity` for rain, else 0.
  - The `'injury'` gap renders as a short card with the marker's summary.
- **The scoreboard shows no weather.**

**Viewer behaviour:**
- **Matchup card:** before the opening kickoff the broadcast shows a matchup card with `matchupText`'s lines for 4 s. It is a timeline entry at t = 0 that pushes the first play's start back by 4 s. The same lines sit in the side panel's header for the whole game.
- **Snow:**
  - The field is drawn with a white layer at alpha `snowCover(t)`, under the players, so it builds up over the game.
  - Yard lines and numbers fade to `1 − 0.6·snowCover`.
  - Falling flakes at a density proportional to `intensity`.
- **Rain:**
  - Slanted streaks over the field at a density of `rainLevel`, angled by the wind.
  - The turf is darkened by 10–20%.
- **Reduced motion** (`prefers-reduced-motion`): no animated particles. Snow cover and the rain darkening still show, with a static, sparse streak overlay for rain.
- **Domes and clear weather:** no effects.

**Lab:**
- `lab game --weather dome|clear|rain|snow|wind --preseason`:

  | Option | Conditions |
  |---|---|
  | snow | 28 °F, 12 mph, intensity 0.8 |
  | wind | 55 °F, 25 mph |
  | rain | 50 °F, 10 mph, intensity 0.7 |

- `lab stats` prints per-game: injuries, motion %, illegal motion, disguise %, QB audibles %, defensive checks %, alerts (with % correct), adjustments.

- [ ] **Step 1: Write the failing tests:**
  - `timeline.test.ts`:
    - `matchup text`: a dome gives `"Indoors (dome)"`; Bergen in snow at intensity 0.8, 28 °F, 18 mph gives the lines `"… , Norway"` and `"28°F · snow, heavy · wind 18 mph"`.
    - `snow builds up over the game`: `snowCover` at Q1 15:00 is 0, at Q2 0:00 is greater than at Q1 10:00, and never exceeds 0.85. In clear weather it is 0 throughout.
    - `the matchup card comes first`: `cardAt(rec, 1)` contains the home nickname, and the first play starts at t ≥ 4.
    - `an injury card holds its gap`.
    - `the scoreboard has no weather`: `scoreboardAt(rec, t)` has no weather field.
  - `game.test.ts`: `D2 probe stays in sane bounds` (20 games): every bound in the Global Constraints, plus `engineVersion === 'd2'`.

- [ ] **Step 2: Run them and see them fail.** Expected: FAIL.

- [ ] **Step 3: Implement the version, the matchup card, the snow and rain drawing, the injury card, and the lab options and stats.**

- [ ] **Step 4: Run them and see them pass.** Then close any browser and run `npm test` and `npm run typecheck`. Expected: all PASS.

- [ ] **Step 5: Verify in the browser** with Playwright. Take screenshots for the owner (demos over descriptions):
  - `npm run lab -- game --league-seed 7 --home BUF --away MIA --seed 1 --weather snow`, then `npm run viewer`:
    - the matchup card at t = 1;
    - the field in Q1 with little snow;
    - the field in Q4 with heavy snow.
  - The same matchup with `--weather rain`: a mid-game frame showing rain.
  - With reduced motion emulated: no particles, but the cover still shows.
  - A play with motion, before and at the snap.
  - An injury card, if one occurs; otherwise try the next seed.
  - Close the browser afterwards.

- [ ] **Step 6: Commit.**

  Message: `feat(viewer,lab): matchup card, snow that builds up, rain, injury cards; D2 stats; engine d2`.

---

## Self-review notes

- **Spec and owner coverage:**

  | Item | Task |
  |---|---|
  | §9 injuries | 10, 11 |
  | §9 weather | 2, 3 |
  | §9 home field | 8 |
  | §10.1 motion | 4 |
  | §10.1 disguise, QB read | 5 |
  | §10.1 audibles | 6 |
  | §10.2 weather | 2 |
  | §10.2 rotation | 9 |
  | §10.3 pre-snap checks | 4, 5, 7 |
  | §11.1 today's results, predictability | 7, 12 |
  | §11.4 | 12 |
  | §14-5 | 12 |
  | §8 secondary fill | 9, 10 |
  | Owner 1 | 1, 2 |
  | Owner 2 | 4 |
  | Owner 3 | 8 |
  | Owner 4 | 10, 11 |
  | Owner 5 | 13 |
  | Owner 6 | 7 |

- **For plan E:** every rate is a named constant to calibrate: injuries, recognition margins, alert thresholds, adjustment thresholds and crowd effects.
- **For project 2:** editing home sites and domes in a UI, and popularity changing over time. Project 1 supplies `setHome` and the `fanSupport` field.
- **Still on the owner's later list:** M4–M7, fouls on kicks the kicking team keeps, and playoff multi-overtime.

