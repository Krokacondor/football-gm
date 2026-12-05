import { expect, test } from 'vitest';
import { LIBRARY } from './playbook/library/index.js';
import { runOn, sims } from './testkit.js';

// User report: in the demo a receiver and a corner ran out the back of the end zone. Steering stopped at the end line, but a player
// told to hit that point at full speed (arrive: false) ran straight through it.
test('nobody runs out the back of the end zone during a red-zone pass', async () => {
  let worst = -Infinity;
  for (const [play, call] of [['gun-empty-00/verts', 'nickel-425/c1'], ['gun-dbl/fade-out', '43-over/c3']] as const) {
    const rs = await sims(150, s => runOn(LIBRARY, play, call, s, { losX: 88 }));
    for (const r of rs) for (const f of r.frames) if (f.t <= r.deadAt) for (let i = 0; i < r.actors.length; i++) worst = Math.max(worst, f.pos[2 * i]);
  }
  // Goal line 12 yards from the line of scrimmage, end line 10 more: no one more than a yard past it.
  expect(worst).toBeLessThanOrEqual(12 + 10 + 1);
}, 300000);
