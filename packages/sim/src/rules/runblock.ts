import type { Alignment } from '../playbook/align.js';
import { clamp } from '../checks.js';
import { slotRole, type RunConcept } from '../playbook/schema.js';
import type { BlockAssignment } from './protection.js';

const OL = ['LT', 'LG', 'C', 'RG', 'RT'];

/** Blocking assignments for a run concept. aimY is the target gap relative to the ball (+ right). def slots with x < 2.5 are on the line. */
/** Draw blocking: after the pass set, drive the man mostly sideways, out of the lane. */
export const DRAW_RIDE = [0.7, 0.6] as const;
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
  } else if (concept === 'counter') {
    // Backside guard kicks out the first man outside the play-side tackle; the backside tackle (or a fullback) wraps up to a linebacker.
    const gSlot = s > 0 ? 'LG' : 'RG', tSlot = s > 0 ? 'LT' : 'RT', g = at(gSlot), pst = at(s > 0 ? 'RT' : 'LT');
    const fb = off.find(a => a.slot === 'FB'), wrapper = fb ?? at(tSlot);
    for (const l of line) {
      if (l.slot === gSlot || (!fb && l.slot === tSlot)) continue;
      const down = dl.filter(d => !usedDl.has(d.slot) && s * (d.y - l.y) <= 0.9 && s * (d.y - l.y) > -2.6).sort((a, b) => Math.abs(a.y - l.y) - Math.abs(b.y - l.y))[0];
      if (down) { usedDl.add(down.slot); out.push({ blocker: l.slot, kind: 'run', target: down.slot, dir: [0.75, -s * 0.65] }); }
      else { const lb = nearestLb(l.y, usedLb); if (lb) usedLb.add(lb.slot); out.push({ blocker: l.slot, kind: 'run', target: lb?.slot, dir: [0.85, -s * 0.5] }); }
    }
    const kick = [...dl, ...lbs].filter(d => !usedDl.has(d.slot) && !usedLb.has(d.slot) && s * (d.y - pst.y) > 0).sort((a, b) => s * (a.y - b.y))[0];
    if (kick) (dl.includes(kick) ? usedDl : usedLb).add(kick.slot);
    out.push({ blocker: gSlot, kind: 'pull', target: kick?.slot, dir: [0.4, s * 0.9], path: [[-2.0, g.y + s * 0.3], [-1.6, pst.y + s * 0.6]] });
    const lb = nearestLb(aimAbs, usedLb); if (lb) usedLb.add(lb.slot);
    out.push(fb ? { blocker: 'FB', kind: 'lead', target: lb?.slot, dir: [0.9, s * 0.3] }
      : { blocker: tSlot, kind: 'pull', target: lb?.slot, dir: [0.9, s * 0.35], path: [[-2.2, wrapper.y + s * 0.3], [-1.8, aimAbs - s * 0.2]] });
  } else if (concept === 'trap') {
    const gSlot = s > 0 ? 'LG' : 'RG', g = at(gSlot);
    const trapped = dl.filter(d => s * (d.y - ball) > 0.3).sort((a, b) => s * (a.y - b.y))[0];
    if (trapped) usedDl.add(trapped.slot);
    for (const l of line) {
      if (l.slot === gSlot) continue;
      const down = dl.filter(d => !usedDl.has(d.slot) && s * (d.y - l.y) <= 0.9 && s * (d.y - l.y) > -2.6).sort((a, b) => Math.abs(a.y - l.y) - Math.abs(b.y - l.y))[0];
      if (down) { usedDl.add(down.slot); out.push({ blocker: l.slot, kind: 'run', target: down.slot, dir: [0.75, -s * 0.6] }); }
      else { const lb = nearestLb(l.y, usedLb); if (lb) usedLb.add(lb.slot); out.push({ blocker: l.slot, kind: 'run', target: lb?.slot, dir: [0.9, -s * 0.3] }); }
    }
    out.push({ blocker: gSlot, kind: 'pull', target: trapped?.slot, dir: [0.5, s * 0.85], path: [[-1.6, ball], [-0.9, (trapped?.y ?? aimAbs) - s * 0.9]] });
  } else if (concept === 'iso' || concept === 'dive' || concept === 'sneak') {
    // Man blocking on the down linemen; the iso linebacker is the fullback's; a sneak wedges straight ahead.
    const fb = off.find(a => a.slot === 'FB'), isoLb = concept === 'iso' && fb ? nearestLb(aimAbs, usedLb) : undefined;
    if (isoLb) usedLb.add(isoLb.slot);
    for (const l of line) {
      const d = dl.filter(x => !usedDl.has(x.slot) && Math.abs(x.y - l.y) < 1.6).sort((a, b) => Math.abs(a.y - l.y) - Math.abs(b.y - l.y))[0];
      const dir: [number, number] = concept === 'sneak' ? [1, clamp((ball - l.y) * 0.05, -0.15, 0.15)] : [0.9, Math.sign(l.y - aimAbs) * 0.3];
      if (d) { usedDl.add(d.slot); out.push({ blocker: l.slot, kind: 'run', target: d.slot, dir }); continue; }
      if (concept === 'sneak') { out.push({ blocker: l.slot, kind: 'run', target: undefined, dir }); continue; }
      const lb = nearestLb(l.y, usedLb); if (lb) usedLb.add(lb.slot); out.push({ blocker: l.slot, kind: 'run', target: lb?.slot, dir });
    }
    if (isoLb) out.push({ blocker: 'FB', kind: 'lead', target: isoLb.slot, dir: [0.9, s * 0.2] });
  } else if (concept === 'duo') {
    // Downhill double teams on the down linemen inside the tackles, climbing to the linebackers; no lateral step.
    const free = new Set(line.map(l => l.slot));
    const inside = dl.filter(d => Math.abs(d.y - ball) < 4.2).sort((a, b) => Math.abs(a.y - aimAbs) - Math.abs(b.y - aimAbs));
    for (const d of inside) {
      const pair = line.filter(l => free.has(l.slot)).sort((a, b) => Math.abs(a.y - d.y) - Math.abs(b.y - d.y)).slice(0, 2);
      if (pair.length < 2 || Math.abs(pair[1].y - d.y) > 2.8) continue;
      usedDl.add(d.slot); const lb = nearestLb(d.y, usedLb); if (lb) usedLb.add(lb.slot);
      for (const l of pair) { free.delete(l.slot); out.push({ blocker: l.slot, kind: 'double', target: d.slot, climbTo: lb?.slot, dir: [0.95, Math.sign(d.y - l.y) * 0.25] }); }
    }
    for (const l of line.filter(x => free.has(x.slot))) {
      const d = dl.filter(x => !usedDl.has(x.slot)).sort((a, b) => Math.abs(a.y - l.y) - Math.abs(b.y - l.y))[0];
      if (d && Math.abs(d.y - l.y) < 2.6) { usedDl.add(d.slot); out.push({ blocker: l.slot, kind: 'run', target: d.slot, dir: [0.95, 0] }); continue; }
      const lb = nearestLb(l.y, usedLb); if (lb) usedLb.add(lb.slot); out.push({ blocker: l.slot, kind: 'run', target: lb?.slot, dir: [0.95, 0] });
    }
    const fb = off.find(a => a.slot === 'FB');
    if (fb) { const lb = nearestLb(aimAbs, usedLb); if (lb) usedLb.add(lb.slot); out.push({ blocker: 'FB', kind: 'lead', target: lb?.slot, dir: [0.9, s * 0.2] }); }
  } else {
    const lateral = concept === 'outsideZone' || concept === 'toss' ? 0.85 : 0.6;
    for (let i = 0; i < line.length; i++) {
      const l = line[i];
      // On outside zone and toss the play-side tackle reaches the widest edge within 3.2 yd; the guard takes the man over the tackle.
      const reach = i === 0 && lateral > 0.8;
      const covered = dl.filter(d => !usedDl.has(d.slot) && s * (d.y - l.y) >= -0.6 && s * (d.y - l.y) < (reach ? 3.2 : 1.8))
        .sort((a, b) => (reach ? s * (b.y - a.y) : Math.abs(a.y - l.y) - Math.abs(b.y - l.y)))[0];
      if (covered) { usedDl.add(covered.slot); out.push({ blocker: l.slot, kind: 'run', target: covered.slot, dir: [0.8, s * lateral] }); continue; }
      const neighbour = out.find(b => b.blocker === line[i - 1]?.slot && b.kind === 'run' && b.target && dl.some(d => d.slot === b.target));
      const lb = nearestLb(l.y + s * 1.5, usedLb);
      if (neighbour && lb) { usedLb.add(lb.slot); neighbour.kind = 'double'; neighbour.climbTo = undefined; out.push({ blocker: l.slot, kind: 'double', target: neighbour.target, climbTo: lb.slot, dir: [0.8, s * lateral] }); }
      else { if (lb) usedLb.add(lb.slot); out.push({ blocker: l.slot, kind: 'run', target: lb?.slot, dir: [0.9, s * lateral * 0.6] }); }
    }
    const fb = off.find(a => a.slot === 'FB');
    if (fb) { const lb = nearestLb(aimAbs, usedLb); if (lb) usedLb.add(lb.slot); out.push({ blocker: 'FB', kind: 'lead', target: lb?.slot, dir: [0.9, s * 0.3] }); }
  }
  // Backside cut-off (zone reach-and-cut, gap hinge): the backside tackle takes a down lineman just outside him instead of climbing,
  // so the backside end can't run the play down from behind. The linebacker he gives up is left for a tight end or the cutback.
  if (concept !== 'sneak') {
    const bt = line[line.length - 1], cur = out.find(b => b.blocker === bt.slot);
    const edge = dl.filter(d => !usedDl.has(d.slot) && s * (d.y - bt.y) < 0 && s * (d.y - bt.y) > -3.5).sort((a, b) => Math.abs(a.y - bt.y) - Math.abs(b.y - bt.y))[0];
    const onLb = cur?.kind === 'run' && !(cur.target && dl.some(d => d.slot === cur.target));
    if (cur && edge && (onLb || cur.kind === 'double')) {
      if (cur.kind === 'double') {   // break the double: the partner blocks the tackle alone and nobody climbs
        const partner = out.find(b => b !== cur && b.kind === 'double' && b.target === cur.target), lb = partner?.climbTo ?? cur.climbTo;
        if (lb) usedLb.delete(lb);
        if (partner) { partner.kind = 'run'; partner.climbTo = undefined; }
        cur.kind = 'run'; cur.climbTo = undefined;
      } else if (cur.target) usedLb.delete(cur.target);
      cur.target = edge.slot; cur.dir = [0.75, -s * 0.65]; usedDl.add(edge.slot);
    }
  }
  if (concept === 'draw' || concept === 'qbDraw') {
    // A draw pass-sets on every down lineman (plan E task 8: one left free by the run scheme reached the QB before the handoff).
    const onDl = (b: BlockAssignment) => OL.includes(b.blocker) && !!b.target && dl.some(d => d.slot === b.target);
    for (const d of dl.slice().sort((a, b) => Math.abs(a.y - ball) - Math.abs(b.y - ball)).slice(0, OL.length)) {
      if (out.some(b => b.target === d.slot && OL.includes(b.blocker))) continue;
      const twice = (b: BlockAssignment) => onDl(b) && out.filter(o => o.target === b.target && onDl(o)).length > 1;   // the second man of a double
      const spare = out.filter(b => OL.includes(b.blocker) && (!onDl(b) || twice(b))).sort((a, b) => Math.abs(at(a.blocker).y - d.y) - Math.abs(at(b.blocker).y - d.y))[0];
      if (!spare) break;
      if (spare.kind === 'double') { const partner = out.find(b => b !== spare && b.kind === 'double' && b.target === spare.target); if (partner) { partner.kind = 'run'; partner.climbTo = undefined; } }
      if (spare.target && !dl.some(x => x.slot === spare.target)) usedLb.delete(spare.target);
      spare.kind = 'run'; spare.target = d.slot; spare.climbTo = undefined; usedDl.add(d.slot);
    }
    // Then each lineman rides his man out of the draw lane, to the side the defender is on (plan E task 9: driven head-on, the pile closed the lane).
    for (const b of out) if (OL.includes(b.blocker)) { b.setUntil = 0.6; const d = dl.find(x => x.slot === b.target); if (d) b.dir = [DRAW_RIDE[0], (d.y >= ball ? 1 : -1) * DRAW_RIDE[1]]; }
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
