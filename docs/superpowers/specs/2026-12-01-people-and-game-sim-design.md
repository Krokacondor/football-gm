# Project 1: People and Game Simulation

Status: approved by the owner on 2026-12-02 (all calls confirmed; playbook section revised at the owner's request). Working folder name `football-gm` is a placeholder; the game has no name yet.

Marks: **[Owner]** = the owner said it. **[Call]** = the designer's decision, open to correction.

## 1. Intent

A web-hosted, fictional pro football league that closely mimics the NFL [Owner]. It is for the owner and 10+ friends, with CPU teams filling the rest [Owner]. It should have the depth of Draft Day Sports: Pro Football (DDS) with the accessibility, daily rhythm and personality of Digital Football League's (DFL) college mode [Owner].

Why a new game [Owner]:

- DFL: six-stat players, text-only games, elemental and joke content, unrealistic salaries, simple logos.
- DDS: each participant must own it, someone must run a server and perform actions for others, the league waits on people, and coaches and staff are uniformly poor.
- Keep from DFL: the league runs itself daily without an admin, traits matter, and there is a daily conversation with a choice. Keep from DDS: almost everything.

Project 1 is the foundation: generated people and a full game simulation that can be watched. The owner named play decisions as one of the hardest parts of the whole product.

### Whole-product order [Call, presented to owner]

1. People and simulation (this document)
2. League, accounts and real-time clock
3. Roster, contracts and free agency
4. Scouting and live seven-round draft
5. Daily conversations
6. Faces and logo builder

Each gets its own design. Settings already known for later projects: 16 teams in the prototype, 32 as an option [Owner]; games Tue/Thu/Sun as a changeable league setting [Call]; no trading cards [Owner]; no romance [Call]; college players are generated prospects only [Owner].

## 2. Goals

1. Generate believable rosters and coaching staffs for 16 or 32 teams.
2. Simulate complete games in which individual checks decide each play.
3. Show those games as 22 circles that look and feel like televised football [Owner].
4. Have coaches make sound, characterful decisions with no user input during games [Owner].
5. Produce statistics within realistic pro ranges.

## 3. Non-goals for project 1

Accounts, hosting, scheduling, standings, trades, contracts, free agency, scouting, draft, player development over time, conversations, faces, logos, sound and commentary. Data needed by those later (for example development ratings) is generated and stored now but has no effect yet.

## 4. Anti-goals

- Circles moving without a football reason, or a picture that contradicts the result [Owner].
- Result-first plays that are acted out afterward without connected checks.
- Silly or magical content, deaths, or traits with no football or personality meaning [Owner].
- Traits that trigger or force a play or outcome [Owner].
- Traits so strong that players without the right ones are worthless [Owner].
- Labels or archetypes for coaches. Show the person and their ratings [Owner].
- Anyone, human or CPU owner, influencing a game after kickoff [Owner].
- A coach pool with no good coaches [Owner].

## 5. Approaches considered

| Approach | Trade-off |
|---|---|
| A. Result first, then animate | Cheapest and easiest to balance, but staged |
| B. Fully emergent physics | Most organic, hardest to balance, fragile |
| **C. Contest-based, smaller scale (chosen)** | Checks at the moments that matter; movement follows real assignments and check results |

The owner asked for individual checks throughout the play (OL vs DL, QB vision, route running, coverage, reads, sensing a sack, throwing it away, taking off in a lane), on a smaller scale, with the play shown properly [Owner]. A throwaway demo of C was built and approved in feel ("This looks really good!") [Owner]. The demo code in `projects/football-play-spike` is not to be carried over.

### Lessons from the demo

- Linked checks at 12–30 per play gave believable cause and effect at roughly 5–15 ms per play.
- Assignments, leverage and read timing matter as much as ratings. Each assignment needs its own tests.
- Defenders must anticipate steady motion and be fooled only by changes of direction.
- Throw openness must compare when defenders and ball can arrive, not just present distance.
- Pursuit must not override run reads and fits.
- Deep safeties and the middle linebacker showed the most unnatural direction flips.
- Known demo defects to design out: checkdowns chosen almost every time, too many long touchdowns after one missed tackle, corners overrunning receivers on scrambles, overlapping blockers, abrupt tackles.

## 6. Architecture [Call]

TypeScript monorepo:

- `sim`: pure library with no browser, network, clock or database use. Input: two teams, conditions, seed. Output: game record.
- `people`: seeded generation of players and coaches.
- `viewer`: browser canvas player for game records. It draws only; it never decides football.
- `lab`: command-line batch runs, calibration report, and play inspector.
- `demo-app`: minimal local web page to choose two generated teams and watch a game.

Rules:

- Identical inputs, seed and engine version give an identical game on the same runtime.
- Store recordings rather than re-simulating in browsers, because math results can vary between runtimes and engine versions. A recording holds seed, engine version, play calls, checks, results, and positions at 10 samples a second or better; the viewer interpolates.
- A recording is divided into timed plays so project 2 can release it progressively. Nobody may receive a future play before it airs. Time between plays goes by fast [Owner, 2026-12-03]: after a normal huddle the picture pauses about 1–2 seconds, then cuts to the next play; hurry-up and spikes are shown with players racing to the line; breaks are short cards. A full broadcast therefore lasts about 15–30 minutes. Project 1's viewer also allows pause, seek and speed for testing.
- Drawing is separate from positions, so circles can later contain faces [Owner]. Initially a circle shows team color and position [Owner].

## 7. People

### 7.1 Players

- First and last names combined randomly; men and women are both in the league [Owner]. Gender has no effect on ratings [Call].
- Age, height, weight, college name, experience, handedness where relevant, primary position, secondary positions.
- Ratings from 1 to 99. Position overall is a weighted summary for display; checks use individual ratings.
- Potential is generated and hidden, for later projects.
- Durability, stamina and current condition. Morale from 0 to 100, with 50 neutral.

| Group | Ratings [Call] |
|---|---|
| Universal | speed, acceleration, agility, strength, stamina, durability, awareness, composure, discipline |
| Passing | short accuracy, medium accuracy, deep accuracy, arm strength, release, field vision, pocket presence, throw on run, ball security |
| Ball carrying | vision, elusiveness, power, balance, ball security |
| Receiving | release, short routes, deep routes, hands, contested catch, after catch |
| Blocking | pass block power, pass block finesse, run block, lead block, footwork |
| Rush / front | power rush, finesse rush, block shedding, run recognition, gap control |
| Coverage | man, zone, press, ball skills, play recognition |
| Defense | tackling, hit power, pursuit |
| Kicking | kick power, kick accuracy, punt power, punt accuracy, hang time, long snapping |
| Returns | return vision, catch security |

Shared names such as ball security are one rating. Every player has every rating; off-position values are generated low.

### 7.2 Personality

Hidden or partly revealed later: ambition, loyalty, greed, work ethic, temperament, leadership, adaptability, confidence. In project 1 temperament affects discipline checks, leadership slightly supports teammates' composure, and confidence affects reaction to mistakes. The rest are stored.

### 7.3 Traits

- A trait changes performance in matching situations. It never changes the call or forces a result [Owner].
- Data definition: name, plain description, eligible positions, situation tags, rating adjustments, rarity.
- Good and bad traits both exist, and a flawed player can be clearly worth having [Owner].
- Adjustments are usually 2–6 rating points in their situation. The combined trait effect on one person in one check is capped at 8 points either way [Call].
- Players have 0–4 traits. Traits are not assigned according to overall rating.
- Project 1 ships about 40. Examples: Punt Returner, Third-Down Back, Press Specialist, Cold Weather, Late-Game Nerves, Hesitant Under Pressure, Fumble-Prone After Contact, Slow Starter.
- Salary-related traits may exist later; none in project 1.

### 7.4 Coaches

Four staff per team: head coach, offensive coordinator, defensive coordinator, special teams coach [Call]. Position coaches may be added in a later project.

Every coach has:

- **Game ratings:** playcalling, in-game adjustments, game management, discipline.
- **People ratings:** morale, game planning (studying opponents; "scouting" is reserved for the draft scout).
- **Development ratings:** QB, RB, WR, TE, OL, DL, LB, CB, S, specialists; plus offense and defense. Position matters more than side [Owner]; weighted 70/30 [Call]. Stored only in project 1.
- **Preferences:** run/pass, aggression, tempo, deep passing, motion and play-action use, blitz, man/zone, risk near midfield.
- **Personality:** flexibility, confidence, temperament, loyalty, ambition.
- **Playbook:** the coordinators' generated books for their side. The head coach decides fourth downs, clock use, timeouts and penalties, and approves halftime changes.

Generation [Owner for intent, Call for numbers]: each coach has at least one real strength (80+) and usually a weakness (50 or below). Strong offensive development usually accompanies weak defensive development and vice versa, with about 5% exceptions. For every rated area, a 16-team pool includes at least three employed coaches and one unemployed coach at 80+. No coach is given a label.

## 8. Rosters

53 players [Owner].

| Position | Min | Typical |
|---|---|---|
| QB | 2 | 3 |
| RB/FB | 2 | 4 |
| WR | 4 | 6 |
| TE | 2 | 3 |
| OT | 3 | 4 |
| OG | 3 | 3 |
| C | 2 | 2 |
| Edge | 4 | 5 |
| Interior DL | 3 | 5 |
| LB | 4 | 5 |
| CB | 4 | 6 |
| S | 3 | 4 |
| K, P, LS | 1 each | 1 each |
| **Total** | **39** | **53** |

Generated rosters vary around typical to suit the coaches' schemes, never below the minimums. All healthy players dress [Call]. The depth chart covers formation packages and returners. In project 1 coaches set it. If injuries empty a position mid-game, the best secondary-position player fills in.

## 9. Game rules [Call: follow current pro rules, simplified as noted]

- Four 15-minute quarters, play and game clocks, three timeouts per half, two-minute timing rules.
- Downs, scoring, safeties, two-point tries, touchbacks, fair catches, onside kicks, kneels, spikes.
- Regular-season overtime is 10 minutes and may end tied; playoff overtime continues to a winner. Both teams get a possession except where a defensive score ends the game.
- Kickoffs use the modern landing-zone alignment; exact yardages live in one rules configuration.
- Penalties: false start, offside, holding (both sides), pass interference (both sides), illegal contact, roughing, face mask, delay, block in the back. Acceptance is decided by the coach.
- No replay challenges, and no ejections.
- Injuries range from a few plays to season-ending. No deaths [Owner] and no career-ending injuries in project 1.
- Weather: temperature, wind, rain, snow, dome. Realistic effects on throwing, kicking, footing and ball security.
- Home field is a small composure and communication effect.

## 10. Play simulation

### 10.1 Structure

1. Both coordinators choose personnel, formation and play.
2. Pre-snap: alignment, motion, disguise, QB read; limited audibles when the QB recognizes a mismatch.
3. Snap to whistle in fixed time steps. Each player always has a current assignment with fallback rules (block, route, zone, man, fit, pursue, convoy, scramble drill).
4. Contests start when the situation creates them and produce results that alter speed, leverage, timing or possession.
5. Whistle, spot, clock, fatigue, injury and statistics.

Movement obeys each player's speed, acceleration and turning limits, so positions and results always agree.

### 10.2 Check formula

Every check uses: relevant ratings, situation (distance, leverage, time), traits, fatigue, injury, morale/composure, weather, and seeded noise. Each is a named, separately tuned curve. Every check records participants, inputs, chance or margin, and outcome for the inspector.

Morale is a small modifier, at most about 3 rating points either way. Fatigue reduces physical ratings progressively; coaches rotate players.

### 10.3 Required checks

| Phase | Checks |
|---|---|
| Pre-snap | front and coverage recognition, disguise, audible, false start/offside |
| Pass protection | each OL/RB/TE vs rusher, help, stunt and blitz pickup, holding |
| Routes | press release, break, zone spot, separation, scramble adjustment |
| Coverage | man reaction, zone recognition and handoff, safety angle |
| QB | reads in progression, perceived openness, anticipation, pressure feel, pocket move, escape, throwaway, run lane, risk choice |
| Throw | velocity, accuracy by distance, platform, pressure, weather, batted ball |
| Catch | adjustment, hands, contest, interception, interference |
| Run | mesh, point-of-attack block, double team and climb, pull, gap fit, carrier vision and cutback |
| After contact | miss, break, drag, gang tackle, strip, out of bounds, slide |
| Special teams | snap, hold, kick, block, coverage lanes, return vision, muff |

Pass checks must allow the QB to correctly choose not to run, hold the ball too long, miss an open receiver, or see a receiver as more open than they are.

### 10.4 Play content

Original generic football concepts, stored as data, with a validator (legal formation, every player assigned, reads valid).

The owner wants a large library, a firm limit per playbook, and coaches able to change their books [Owner].

A **play** is a formation plus concept, such as "Shotgun Trips Right, Dagger." Library targets [Call]:

| Side | Formations or fronts | Concepts | Plays in library |
|---|---|---|---|
| Offense | about 35 (under center, shotgun, pistol, 1–5 receivers, heavy, goal line, bunch/trips/empty) | about 70 pass, 30 run, 25 screen and play-action, 10 short-yardage | about 450 |
| Defense | about 12 fronts in 4-3, 3-4, nickel, dime and goal-line families | about 22 coverages and 25 pressures | about 250 |
| Special teams | fixed standard units | | about 25 |

Two layers, as NFL teams work: a **playbook** (the scheme's binder) and a weekly **game plan** (the call sheet) drawn from it [Owner, 2026-12-02: "Makes each coach feel more unique"].

Limits [Owner]:

- **Playbook:** offensive coordinators hold at most 300 plays, defensive coordinators at most 150. Special teams books are not limited.
- **Game plan:** about 150 offensive and about 75 defensive plays, chosen from the playbook each week [Call]. Only game-plan plays can be called in a game.
- Both layers must cover every down-and-distance, field zone and personnel need. A validator rejects books and game plans with gaps.
- A generated playbook reflects the coordinator's scheme and preferences, so two coaches visibly differ. Game plans add a second layer of difference: how each coach reads the opponent and their own roster.

Changes [Call]:

- New coordinators bring their own playbook.
- The playbook changes mainly in the offseason, when a coordinator may rebuild up to half of it around the roster. In the season, a coordinator may add or drop at most 5 playbook plays a week.
- The game plan is rebuilt every week from the playbook, after reviewing what failed, what personnel fit, and the coming opponent. Better adjustments and playcalling ratings make better choices; stubborn coaches carry more of last week's plan forward.
- A coach never changes the playbook or game plan during a game.
- Every playbook change is logged with a short reason, ready for the league news in project 2. Game plans are kept per game for review.

## 11. Coach decisions

### 11.1 Playcalling

Score each available call by: coach preference, playbook emphasis, situation, available personnel, matchup estimate, today's results, predictability, fatigue, weather, and score/clock. Choose randomly among good options by weight. Better playcalling ratings reduce the error in matchup and situation estimates.

### 11.2 GM lean

Before a game a GM may ask for a slight lean toward run or pass [Owner]. Style and playbook remain dominant [Owner]. A 50/50 coach asked to run becomes about 55/45 [Owner]. Flexibility and personality change the shift to between 2 and 8 percentage points in neutral situations [Call]. Situation may override it. No lean is also valid. Project 1 exposes it as an input. The other game-planning controls belong to later projects.

### 11.3 Fourth down and scoring choices

Estimate win probability for go, kick and punt using this team's offense, this kicker's range in these conditions, the opponent, field position, score, time and timeouts. Coach game management controls estimate quality; aggression and temperament move the threshold. A coach may make a believable mistake but never an absurd one, such as punting on fourth down while trailing on the last play. Guardrails apply to every coach.

Same method for two-point tries, onside kicks, field goals before halftime, timeouts, tempo, spikes, kneels, intentional safeties and garbage time.

### 11.4 Adjustments

Small changes between drives and larger ones at halftime [Owner]. Coaches observe results with limited accuracy, form a few hypotheses (for example "right tackle is losing" or "they sit on short routes"), and respond with help, different concepts, coverage shifts, pressure changes, or substitution for poor play. The adjustments rating controls speed, correctness and number; the playbook limits what is possible. Each adjustment is logged.

## 12. Viewer

- Broadcast-style horizontal field with the full width visible, smooth ball-following camera, line of scrimmage and first-down line.
- Score, clock, down and distance, possession, timeouts, last play, drive summary and play-by-play.
- Circles with team color and position. Colors are chosen to stay distinguishable, with home and away marks that do not rely on color alone.
- Ball visible in flight and possession clearly marked. Tackles show momentum and finish; overlapping bodies separate enough to read.
- Time between plays is kept short (see §6): huddles are a 1–2 second pause, then a cut to the next formation; hurry-up and spikes show players racing to the line; substitutions happen during cuts and cards.
- Testing mode adds pause, seek, speed, assignments and checks. The audience view hides checks.
- Keyboard-usable controls and reduced-motion support. Works at phone width with the field in landscape.
- Visual identity is left to a separate Impeccable pass after the football works. It must be original, not resembling DFL or DDS.

## 13. Calibration

Run at least 2,000 games between generated teams. Targets per team per game, as approximate modern pro ranges the builder must verify against a public source before locking:

| Measure | Target |
|---|---|
| Points | 20–25 |
| Offensive plays | 60–67 |
| Completion rate | 62–67% |
| Yards per attempt | 6.6–7.4 |
| Sacks | 2.0–2.8 |
| Interception rate | 1.9–2.7% |
| Yards per carry | 4.1–4.7 |
| Runs of 20+ yards | 2–4% of carries |
| Passes of 20+ yards | 7–10% of attempts |
| Fumbles lost | 0.3–0.7 |
| Third-down rate | 36–42% |
| Fourth-down attempts | 1.1–1.9 |
| Field goals made | 82–89% |
| Accepted penalties | 5–7 |

Also check distributions, not only averages: target shares by position, individual season-pace leaders, blowouts and close games, win rate by team-strength gap (the better team should usually win but upsets must happen), and home advantage of 52–57%.

Sensitivity checks: raising one rating by 10 produces a sensible change in its own area. Trait checks: no single trait changes a starter's season production by more than about 10%, return specialists excepted.

## 14. Testing and acceptance

Built test-first. Required: unit tests for checks and assignments; legality tests for rules and clock; property tests (no invalid positions, 11 per side, score consistent with events); determinism; scenario tests for coach decisions; motion tests (speed and acceleration limits, direction flips without an event, players with no assignment); browser checks with Playwright.

Project 1 is accepted when:

1. A generated 16-team league can play a full set of games from the command line with no errors.
2. Calibration targets and distribution checks pass.
3. A game simulates in under 10 seconds on the owner's PC.
4. The owner watches at least one complete game and agrees it looks like football.
5. Coach scenario tests pass, including fourth downs, clock and halftime adjustments, and different coaches visibly call different games. Playbook and game-plan limits, coverage validation, weekly game plans and offseason changes work as described in 10.4.
6. The GM lean measurably shifts neutral-situation calls by 2–8 points.
7. Coach generation meets the strength guarantees in 7.4.

Suggested milestones: people → run and pass core → full play library → special teams, rules and clock → coach decisions → calibration → full-game viewer. The owner should be shown watchable games after the pass/run core and again after coach decisions.

## 15. Left to the builder

Package tools, rendering details, numerical curves, internal data layout, name lists (common, varied, with no real-player targeting), college names (fictional), exact trait list, concept list, and time-step size, within the constraints above.
