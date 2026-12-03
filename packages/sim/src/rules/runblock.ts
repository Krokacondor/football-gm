import type { Alignment } from '../playbook/align.js';
import { slotRole, type RunConcept } from '../playbook/schema.js';
import type { BlockAssignment } from './protection.js';

const OL = ['LT', 'LG', 'C', 'RG', 'RT'];

/** Blocking assignments for a run concept. aimY is the target gap relative to the ball (+ right). def slots with x < 2.5 are on the line. */
export function runBlockRules(concept: RunConcept, aimY: number, off: Alignment[], def: Alignment[]): BlockAssignment[] {
  const s = aimY >= 0 ? 1 : -1;
  const at = (slot: string) => off.find(a => a.slot === slot)!;
  const ball = at('C').y;
  const line = OL.map(at).sort((a, b) => s * (b.y - a.y));        // play side first
  const dl = def.filter(d => d.x < 2.5 && Math.abs(d.y - ball) < 9);
  const lbs = def.filter(d => d.x >= 2.5 && d.x < 7 && Math.abs(d.y - ball) < 9);
  const aimAbs = ball + aimY;
  const nearestLb = (y: number, exclude: Set<string>) => lbs.filter(l => !exclude.has(l.slot)).sort((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y))[0];
  const out: BlockAssignment[] = [];
  const usedDl = new Set<string>(), usedLb = new Set<string>();

  if (concept === 'power') {
    const pullSlot = s > 0 ? 'LG' : 'RG', pull = at(pullSlot);
    for (const l of line) {
      if (l.slot === pullSlot) continue;
      const inside = dl.filter(d => !usedDl.has(d.slot) && s * (d.y - l.y) <= 0.9 && s * (d.y - l.y) > -2.6).sort((a, b) => Math.abs(a.y - l.y) - Math.abs(b.y - l.y))[0];
      if (inside) { usedDl.add(inside.slot); out.push({ blocker: l.slot, kind: 'run', target: inside.slot, dir: [0.75, -s * 0.65] }); }
      else { const lb = nearestLb(l.y, usedLb); if (lb) usedLb.add(lb.slot); out.push({ blocker: l.slot, kind: 'run', target: lb?.slot, dir: [0.85, -s * 0.5] }); }
    }
    const lbTarget = nearestLb(aimAbs, usedLb); if (lbTarget) usedLb.add(lbTarget.slot);
    out.push({ blocker: pullSlot, kind: 'pull', target: lbTarget?.slot, dir: [0.9, s * 0.35], path: [[-2.0, pull.y + s * 0.3], [-1.5, aimAbs - s * 0.6]] });
    const kickOut = dl.filter(d => !usedDl.has(d.slot) && s * (d.y - ball) > 0).sort((a, b) => s * (b.y - a.y))[0] ?? dl.sort((a, b) => s * (b.y - a.y))[0];
    const lead = off.find(a => a.slot === 'FB');
    if (lead && kickOut) { usedDl.add(kickOut.slot); out.push({ blocker: 'FB', kind: 'lead', target: kickOut.slot, dir: [0.4, s * 0.9] }); }
  } else {
    const lateral = concept === 'outsideZone' ? 0.85 : 0.6;
    for (let i = 0; i < line.length; i++) {
      const l = line[i];
      const covered = dl.filter(d => !usedDl.has(d.slot) && s * (d.y - l.y) >= -0.6 && s * (d.y - l.y) < 1.8).sort((a, b) => Math.abs(a.y - l.y) - Math.abs(b.y - l.y))[0];
      if (covered) { usedDl.add(covered.slot); out.push({ blocker: l.slot, kind: 'run', target: covered.slot, dir: [0.8, s * lateral] }); continue; }
      const neighbour = out.find(b => b.blocker === line[i - 1]?.slot && b.kind === 'run' && b.target && dl.some(d => d.slot === b.target));
      const lb = nearestLb(l.y + s * 1.5, usedLb);
      if (neighbour && lb) { usedLb.add(lb.slot); neighbour.kind = 'double'; neighbour.climbTo = undefined; out.push({ blocker: l.slot, kind: 'double', target: neighbour.target, climbTo: lb.slot, dir: [0.8, s * lateral] }); }
      else { if (lb) usedLb.add(lb.slot); out.push({ blocker: l.slot, kind: 'run', target: lb?.slot, dir: [0.9, s * lateral * 0.6] }); }
    }
    const fb = off.find(a => a.slot === 'FB');
    if (fb) { const lb = nearestLb(aimAbs, usedLb); if (lb) usedLb.add(lb.slot); out.push({ blocker: 'FB', kind: 'lead', target: lb?.slot, dir: [0.9, s * 0.3] }); }
  }
  // Tight ends: block the nearest unblocked man on their side; receivers stalk the nearest defensive back.
  for (const te of off.filter(a => slotRole(a.slot) === 'TE')) {
    const t = [...dl, ...lbs].filter(d => !usedDl.has(d.slot) && !usedLb.has(d.slot)).sort((a, b) => Math.hypot(a.x - te.x, a.y - te.y) - Math.hypot(b.x - te.x, b.y - te.y))[0];
    if (t) { (dl.includes(t) ? usedDl : usedLb).add(t.slot); out.push({ blocker: te.slot, kind: 'run', target: t.slot, dir: [0.6, Math.sign(te.y - ball) * 0.8] }); }
  }
  const dbs = def.filter(d => d.x >= 4 && !lbs.includes(d));
  for (const wr of off.filter(a => slotRole(a.slot) === 'WR')) {
    const t = dbs.sort((a, b) => Math.abs(a.y - wr.y) - Math.abs(b.y - wr.y))[0];
    if (t) out.push({ blocker: wr.slot, kind: 'stalk', target: t.slot, dir: [0.9, Math.sign(wr.y - ball) * 0.3] });
  }
  return out;
}
