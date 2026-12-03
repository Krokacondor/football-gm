import type { Actor } from '../actors.js';
import { launch } from '../ball.js';
import { addBlock, type Brain, type World } from '../engine.js';
import type { CoverAssignment } from '../rules/coverage.js';
import { passBlock, runBlock } from './blocking.js';
import { go } from './common.js';
import { evaluateThrow, throwTo } from './qb.js';

type Pt = { x: number; y: number };
const screenOf = (w: World) => w.play!.screen!;
const targetActor = (w: World): Actor => w.byId.get(`O:${screenOf(w).target}`)!;
/** Where the screen will be caught: the end of the target's path. */
function catchArea(w: World): Pt {
  const t = targetActor(w), path = (w.shared.paths as Record<string, Pt[]> | undefined)?.[t.id];
  return path?.at(-1) ?? { x: t.x, y: t.y };
}

/** Linemen on a screen: pass-set until the release, then get in front of the catch on the nearest unclaimed second-level defender or DB. */
export const screenBlock: Brain = (self, w) => {
  if (w.t < screenOf(w).release && !w.carrier) { passBlock(self, w); return; }
  if (!self.mem.screenOut) {
    self.mem.screenOut = 1;
    for (const b of w.blocks) if (b.blocker === self.slot && !b.done) b.done = true;
    const c = catchArea(w), cover = (w.shared.cover ?? {}) as Record<string, CoverAssignment>;
    const claimed = (w.shared.screenClaimed ??= []) as string[];
    const d = w.actors.filter(a => a.side === 'D' && cover[a.slot]?.kind !== 'rush' && !claimed.includes(a.slot) && Math.hypot(a.x - self.x, a.y - self.y) < 16)
      .sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0];
    if (d) { claimed.push(d.slot); addBlock(w, { blocker: self.slot, kind: 'stalk', target: d.slot, dir: [0.9, Math.sign(c.y - w.losY) * 0.3] }); }
  }
  runBlock(self, w);
};

/** Quarterback on a screen: no progression. Throw when the target settles or at release + 0.35 s; a covered back or tight end screen is thrown away. */
export const qbScreen: Brain = (qb, w) => {
  if (w.ball.mode === 'snap') return;
  if (w.ball.holder !== qb || w.dead || qb.mem.wrap !== undefined) { go(qb, w, qb.x, qb.y, { k: 0.5 }); return; }
  const sc = screenOf(w), t = targetActor(w);
  go(qb, w, (w.shared.snapTime as number) > 0.3 ? -6.6 : -6, w.losY, { k: 0.5 });
  const path = (w.shared.paths as Record<string, Pt[]> | undefined)?.[t.id] ?? [];
  const settled = (t.mem.wi as number ?? 0) >= path.length - 1 && w.t > 0.3;
  if (!settled && w.t < sc.release + 0.35) return;
  const near = Math.min(...w.actors.filter(d => d.side === 'D').map(d => Math.hypot(d.x - t.x, d.y - t.y)));
  if (near < 1.5 && sc.kind !== 'wr') {
    w.log.add({ kind: 'decision', actors: [qb.id], inputs: { defender: Math.round(near * 10) / 10 }, ok: false, outcome: 'screen is covered, throws it away' });
    launch(w, qb, 8, (qb.y >= w.losY ? 1 : -1) * 30, 1.1, null); return;
  }
  w.log.add({ kind: 'read', actors: [qb.id, t.id], inputs: { defender: Math.round(near * 10) / 10 }, ok: true, outcome: `screen to ${t.slot}` });
  throwTo(w, qb, evaluateThrow(w, qb, t), 1, { tags: w.tags });
};
