# football-gm

A web-hosted pro football GM league: a fictional league that follows the NFL rulebook, where friends each run a team and the CPU runs the rest. Early prototype, in progress.

**Watch a simulated game:** https://krokacondor.github.io/football-gm/

Other demo games: [rain](https://krokacondor.github.io/football-gm/?rec=recordings/rain.json) · [snow](https://krokacondor.github.io/football-gm/?rec=recordings/snow.json) · [scrimmage](https://krokacondor.github.io/football-gm/?rec=recordings/scrimmage.json)

Every play is simulated player by player. The circles are players, in team colors and labeled by position. The coaches call every play from their own playbooks, and the panel on the right shows the play-by-play and the individual contests (blocks, catches, tackles) as they happen. The demo games are re-simulated on every update, so they always show the current engine.

## What's built so far

- Generated players and coaches, with ratings, traits and personalities.
- A play library and team playbooks; coaches build a weekly game plan from their playbook.
- A full-game simulator: NFL rules, the clock, penalties, kicking, overtime and weather.
- A calibration lab that runs thousands of games and checks the results against real NFL rates (completion %, yards per carry, sacks, scoring and more).

## Running it locally

Requires Node 22+.

```sh
npm install
npm run lab -- game --out packages/viewer/public/recordings/game.json   # simulate a game
npm run viewer                                                           # open the viewer
npm test
```

## Layout

| Package | What it holds |
|---|---|
| `packages/core` | Shared types and the seeded random generator |
| `packages/people` | Players, coaches and league generation |
| `packages/sim` | Plays, playbooks and the game simulator |
| `packages/lab` | Command-line tools and the calibration gate |
| `packages/viewer` | The browser game viewer |
