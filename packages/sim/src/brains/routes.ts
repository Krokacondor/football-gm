import type { Rng } from '@fgm/core';
import type { SituationTag } from '@fgm/people';
import type { Actor } from '../actors.js';
import { clamp, opposed } from '../checks.js';
import { HALF_WIDTH } from '../constants.js';
import type { Brain, World } from '../engine.js';
import { routePath } from '../playbook/routes.js';
import { foulCheck } from '../game/penalties.js';

/** Coverage fouls when a man defender is beaten at the break (× foulScale): defensive holding before / after the throw, and illegal contact. */
export const HOLD_D_BASE = 0.27, HOLD_D_LATE = 0.08, CONTACT_BASE = 0.12;
import { effective } from '../ratings.js';
import type { CoverAssignment } from '../rules/coverage.js';
import { convoy } from './carrier.js';
import { go, qbOf } from './common.js';

type Pt = { x: number; y: number };

export function routeBreakOutcome(rng: Rng, receiver: Actor, defender: Actor, tags: readonly SituationTag[], deep = false) {
  const rt = { tags }, man = tags.includes('manCoverage');
  const r = 0.6 * effective(receiver, deep ? 'deepRoutes' : 'shortRoutes', rt) + 0.4 * effective(receiver, 'agility', rt);
  const d = 0.6 * effective(defender, man ? 'manCoverage' : 'zoneCoverage', rt) + 0.4 * effective(defender, 'agility', rt);
  const margin = opposed(rng, r, d, 13);
  return { margin, foolSeconds: clamp(0.06 + 0.012 * margin, 0, 0.38) };
}

/** Build every receiver's route path at the snap and run release checks against press coverage. */
export function prepareRoutes(w: World): void {
  const paths: Record<string, Pt[]> = {};
  const cover = (w.shared.cover ?? {}) as Record<string, CoverAssignment>;
  for (const [slot, r] of Object.entries(w.play?.routes ?? {})) {
    const a = w.byId.get(`O:${slot}`); if (!a || !r) continue;
    paths[a.id] = routePath(r.route, r.depth, a.y, { x: a.x }, w.losY);
    a.mem.wi = 0; a.mem.startAt = 0.1 + (slot === 'RB' || slot === 'FB' ? 0.5 : 0);
    const presser = Object.entries(cover).find(([, c]) => c.kind === 'man' && c.target === slot)?.[0];
    const p = presser ? w.byId.get(`D:${presser}`) : undefined;
    // A receiver in motion can't be jammed at the line.
    if (p && !a.mem.motion && Math.hypot(p.x - a.x, p.y - a.y) < 1.8) {
      const margin = opposed(w.rng, effective(a, 'routeRelease', { tags: w.tags }), effective(p, 'press', { tags: [...w.tags, 'manCoverage'] }), 10);
      const delay = clamp(0.35 - 0.01 * margin, 0, 0.7);
      a.mem.startAt = (a.mem.startAt as number) + delay;
      w.log.add({ kind: 'release', actors: [a.id, p.id], inputs: { margin: Math.round(margin) }, margin, ok: delay < 0.2, outcome: delay < 0.2 ? 'clean release' : `jammed for ${delay.toFixed(1)} s` });
    }
  }
  w.shared.paths = paths;
}

function coverer(w: World, rec: Actor): Actor | undefined {
  const cover = (w.shared.cover ?? {}) as Record<string, CoverAssignment>;
  const man = Object.entries(cover).find(([, c]) => c.kind === 'man' && c.target === rec.slot)?.[0];
  if (man) return w.byId.get(`D:${man}`);
  return w.actors.filter(d => d.side === 'D' && cover[d.slot]?.kind !== 'rush').sort((a, b) => Math.hypot(a.x - rec.x, a.y - rec.y) - Math.hypot(b.x - rec.x, b.y - rec.y))[0];
}

export const scrambleDrill: Brain = (self, w) => {
  const qb = qbOf(w);
  go(self, w, self.x + (self.x < 14 ? 3 : -3), self.y + clamp(qb.y - self.y, -4, 4) * 0.5, { k: 0.8 });
};

export const routeRunner: Brain = (self, w) => {
  const flight = w.ball.flight;
  // Chasing the ball: an overthrow toward the sideline is played from no more than a yard out of bounds (plan E).
  if (w.ball.mode === 'air' && flight?.target === self.id) { const ty = clamp(flight.toY, -HALF_WIDTH, HALF_WIDTH); go(self, w, flight.toX, ty, { arrive: ty !== flight.toY || Math.hypot(self.x - flight.toX, self.y - ty) < 0.6 }); return; }
  if (w.scramble) { scrambleDrill(self, w); return; }
  if (w.carrier && w.carrier !== self && w.carrier !== qbOf(w)) { convoy(self, w); return; }
  const path = (w.shared.paths as Record<string, Pt[]> | undefined)?.[self.id];
  if (!path || w.t < (self.mem.startAt as number ?? 0.1)) return;
  const i = self.mem.wi as number ?? 0, wp = path[i], next = path[i + 1];
  if (!wp) { go(self, w, self.x, self.y); return; }
  let turn = 0;
  if (next) { const a = Math.atan2(wp.y - self.y, wp.x - self.x), b = Math.atan2(next.y - wp.y, next.x - wp.x); turn = Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))); }
  const d = Math.hypot(wp.x - self.x, wp.y - self.y), brake = turn > 0.5 && d < 3;
  go(self, w, wp.x, wp.y, { arrive: !next, k: brake ? clamp(1 - turn * 0.32, 0.4, 1) : 1 });
  if (d < 0.7) {
    if (next && turn > 0.5 && !self.mem.broke) {
      self.mem.broke = true;
      const def = coverer(w, self);
      if (def) {
        const manTags = ((w.shared.cover as Record<string, CoverAssignment>)[def.slot]?.kind === 'man') ? ['manCoverage' as const] : ['zoneCoverage' as const];
        const o = routeBreakOutcome(w.rng, self, def, [...w.tags, ...manTags], wp.x > 10);
        def.mem.foolUntil = w.t + 0.9; def.mem.foolBy = o.foolSeconds;
        w.log.add({ kind: 'routeBreak', actors: [self.id, def.id], inputs: { margin: Math.round(o.margin) }, margin: o.margin, ok: o.margin > 0,
          outcome: o.margin > 12 ? 'creates clean separation' : o.margin > 0 ? 'gains half a step' : 'stays in phase' });
        // A man defender beaten at the break downfield grabs: holding (or, short of a grab, illegal contact) before the throw; holding after it.
        if (manTags[0] === 'manCoverage' && o.margin >= 10 && self.x > 5) {
          const thrown = w.events.some(e => e.kind === 'throw'), inputs = { margin: Math.round(o.margin) };
          if (thrown) foulCheck(w, 'holdingD', def, HOLD_D_LATE, inputs);
          else if (!foulCheck(w, 'holdingD', def, HOLD_D_BASE, inputs)) foulCheck(w, 'illegalContact', def, CONTACT_BASE, inputs);
        }
      }
    }
    self.mem.wi = i + 1;
  }
};
