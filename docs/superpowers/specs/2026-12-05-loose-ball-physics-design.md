# Loose-ball physics — design

Date: 2026-12-05 · Status: draft for approval · Requested by the user during plan E (calibration).

## Why

Watching replays, a loose football moves wrong. A fumble or muff slides in a straight line for 3–6 yards over 0.7 s, and an uncaught punt rolls straight on for about 5 yards. The only "bounce" is a height wobble drawn by the viewer. Recovery is a single dice roll between the nearest one or two players within 1 yard, once the ball settles: nobody ever misses, knocks it on, or piles on.

A real football hitting the turf is unpredictable, and that chaos is part of the drama of a fumble. The user wants loose balls to look and play like real ones, under NFL rules.

## Goals

1. **Bounces like a football.** Every loose ball — fumble, muff, uncaught punt or kickoff, blocked kick — travels under its own motion: it flies, hits the ground, and bounces irregularly until it rolls to a stop or is grabbed. Each ground contact is one of three kinds:
   - **nose-first:** it kicks off at a sharp random angle, sometimes backward, and loses a lot of speed;
   - **flat:** it skids low and slows quickly;
   - **end over end:** it rolls on in roughly the same direction.

   No two loose balls take the same path. The replay shows the hops.
2. **A failed grab can knock it on.** A player who reaches for the ball and misses can bat it in a new direction, so the chase starts over. Ball skills (defense) and ball security (offense) make a miss less likely.
3. **Fumbles draw a pile.** Nearby players converge and dive on the ball.
   - The first player to get it in his grasp keeps it almost always.
   - Rarely (about 1 pile in 20) it moves in the pile: it is stripped underneath and possession changes, revealed when the pile clears.
   - The pile is visible: bodies stacked on the spot for a moment before the whistle.
4. **NFL out-of-bounds rules** (rulebook 8-3-3/4, free and scrimmage kick rules). Bouncier balls reach the sideline far more often, so the known gap (the ball is stopped 0.5 yd inside the sideline) is closed:
   - **fumble backward and out:** last team in possession, at the inbounds spot;
   - **fumble forward and out:** last team in possession, at the spot of the fumble;
   - **fumble into the opponent's end zone and out:** touchback;
   - **fumbled in or into own end zone and out:** safety or touchback by impetus;
   - **fourth-down fumble out of bounds** with no change of possession, short of the line to gain: the defense's ball where it went dead (8-3-3(d));
   - **scrimmage kick out of bounds:** receivers' ball at the inbounds spot;
   - **free kick out of bounds:** as the kickoff rules already in the sim say.
5. **Recoveries stay NFL-balanced.** The share of fumbles each side recovers stays close to the NFL's. The gate rows "fumbles lost" (0.3–0.7 per team-game) and "kick returns lost by fumble" (≤ 1.5%) stay in band.

## Non-goals

- Modelling the ball's orientation and spin as a true prolate spheroid (approach C below).
- Changing when fumbles happen (fumble chance per hit is unchanged).
- New viewer art. The viewer already draws the ball's height from each frame; only the frames change. A pile is shown by the players' positions (stacked and grounded), not by new sprites.

## Anti-goals (a failure even if it technically works)

- A loose ball that looks scripted: the same hop pattern every time, or straight lines with wobble.
- Pin-ball chaos: balls batted around for many seconds, or most grabs missed. In the NFL most loose balls are fallen on within a second or two of settling.
- Possession lottery: piles that flip possession often. First on the ball keeps it almost always.
- A sideline that ignores the rules: a ball rolling out must be spotted as the rulebook says.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| A | **Scripted hops.** When the ball comes loose, roll its whole path once (3–5 hops, each with a random kind, length and direction), then follow it. | Cheapest, closest to today. The ball can't react mid-path: a missed grab replaces the rest of the script. |
| **B** | **Real ball motion, step by step** — chosen by the user. The ball gets its own position, velocity and height every tick like a player. Gravity brings it down, each ground contact rolls a bounce kind, friction stops it. | Moderate work. Knock-ons are just a push on the ball, and sideline crossings fall out naturally. |
| C | True football-shaped rigid-body physics (orientation, spin, contact point). | Most authentic on paper, hard to tune, and the top-down viewer couldn't show most of it. |

**Chosen: B**, by the user.

## Decided

- **Ball state.** While the ball is loose it has position (x, y, z) and velocity (vx, vy, vz), integrated every tick in the existing world step. Gravity is 9.8 m/s² ≈ 10.7 yd/s².
- **Ground contact.** When z reaches 0 with downward speed, roll a bounce kind. The kind's odds depend on how steeply and fast the ball arrives: a high punt coming down steep favours nose-first; a fumble squirting out low favours flat and end over end. Each kind sets the new vertical speed (restitution), how much horizontal speed is kept, and the new direction (a random turn: wide for nose-first, including backward; small for flat and end over end). Once vertical speed is tiny the ball rolls, with rolling friction, until it stops.
- **Launch.**
  - **Fumble:** the ball leaves the carrier with his velocity plus a random pop.
  - **Muff:** it rebounds off the receiver.
  - **Uncaught punt or kickoff:** it keeps its flight velocity when it lands.
  - **Blocked kick:** it caroms off the blocker.
- **Grab attempts.** A player who reaches the ball (within arm's length; a dive extends it) makes a grab check: ball skills or ball security, how fast and high the ball is moving, and noise. On a success he has it in his grasp. On a miss, the ball takes a push in a direction set by his approach plus noise (a bat), and he may stumble or go to the ground for a moment. A ball still bouncing is harder to grab than one at rest.
- **Pile.** On a fumble (not a clean scoop in the open field), players within a few yards converge and dive.
  - Whoever first has it in his grasp is the recoverer, unless the rare in-pile strip fires: about 1 in 20 piles, weighted by strength and ball security, and a strip changes possession.
  - The pile holds the bodies on the spot for about a second before the whistle.
  - A clean scoop-and-score stays possible when the ball bounces to someone in space, but that player still has to make the grab check.
- **Out of bounds.** The ball crossing a sideline or end line ends the play and is spotted by the rules in goal 4. The play outcome carries enough to apply them: last possession, spot of the fumble, the out-of-bounds spot, and impetus near the goal lines.
- **Determinism.** Everything is drawn from the world's seeded rng, as today, so a game replays identically from its seed.
- **Calibration.** The game-level gate (plan E) re-runs after this lands. Fumbles lost, kick-return fumbles and FG/punt rows must stay in band.

## Left to the builder

- Exact constants: restitution and turn spread per bounce kind, friction, grab reach, the miss-push size, the pile radius and duration, the strip rate (start near 5%). Tune them so a typical fumble is settled within about 1–2 s of hitting the ground, and a punt left to bounce travels a realistic 5–15 yd past its landing with an occasional backward kick.
- How the existing recovery contest (`looseBallSystem`) and the loose-ball chase radius (`engine.ts`, 8 yd) are folded into the new motion and grab checks.
- How punt "downing" by the coverage team (today: the ball rolls for up to 3 s, then it is downed) works with a ball that can still be moving. The coverage team should be able to down it once it is nearly at rest, or let it roll toward the goal line.
- Fourth-down, after-two-minute and try fumble rules (8-7-5, 8-7-6: only the fumbler may advance for his own team) are a separate gap. Keep the recovery code shaped so they can be added; they are not part of this change unless the user asks.

## Current code this touches

- `packages/sim/src/ball.ts`: `startLoose` (straight-line skid, sideline clamp) and `looseBallSystem` (settle-then-roll recovery).
- `packages/sim/src/engine.ts`: `BallState`, and the loose-ball chase (players within 8 yd switch to `looseBrain`).
- `packages/sim/src/special/play.ts`: punt landing and roll, muffs, blocked kicks, downing, `mayRecover` rules, and outcome spotting.
- `packages/sim/src/play.ts` and `game/game.ts`: outcome and spot of scrimmage fumbles, including out of bounds.
- `packages/sim/src/play.ts` `Frame`: the ball triple (x, y, z) per frame is already recorded, so the viewer needs no format change.
