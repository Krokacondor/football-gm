import type { Alignment } from '../playbook/align.js';
import { ELIGIBLE, strongSide } from '../playbook/align.js';
import type { DefenseCall, Front } from '../playbook/schema.js';
import { rushersFor } from './protection.js';

export type Landmark = 'deepL' | 'deepM' | 'deepR' | 'deepHole' | 'deepHalfL' | 'deepHalfR' | 'quarterL1' | 'quarterL2' | 'quarterR2' | 'quarterR1'
  | 'flatL' | 'flatR' | 'curlL' | 'curlR' | 'hookL' | 'hookR' | 'hookM';
export type CoverAssignment = { kind: 'man'; target: string } | { kind: 'zone'; landmark: Landmark } | { kind: 'rush' } | { kind: 'spy'; target: 'QB' } | { kind: 'robber' };

/** x = depth, y = lateral offset from the middle of the field (blended with the ball position at use). lo/hi bound deep areas. */
export const LANDMARKS: Record<Landmark, { x: number; y: number; lo?: number; hi?: number }> = {
  deepL: { x: 17, y: -18, lo: -30, hi: -9 }, deepM: { x: 19, y: 0, lo: -9, hi: 9 }, deepR: { x: 17, y: 18, lo: 9, hi: 30 }, deepHole: { x: 15, y: 0, lo: -9, hi: 9 },
  deepHalfL: { x: 16, y: -11, lo: -30, hi: 0 }, deepHalfR: { x: 16, y: 11, lo: 0, hi: 30 },
  quarterL1: { x: 14, y: -17, lo: -30, hi: -11 }, quarterL2: { x: 14, y: -6, lo: -11, hi: 0 }, quarterR2: { x: 14, y: 6, lo: 0, hi: 11 }, quarterR1: { x: 14, y: 17, lo: 11, hi: 30 },
  flatL: { x: 6, y: -17 }, flatR: { x: 6, y: 17 }, curlL: { x: 9.5, y: -12 }, curlR: { x: 9.5, y: 12 },
  hookL: { x: 9, y: -5 }, hookR: { x: 9, y: 5 }, hookM: { x: 9, y: 0 },
};
export const isDeep = (l: Landmark): boolean => l.startsWith('deep') || l.startsWith('quarter');

export function assignCoverage(call: DefenseCall, front: Front, def: Alignment[], off: Alignment[], ranks: Record<string, string>, losY: number): Record<string, CoverAssignment> {
  const out: Record<string, CoverAssignment> = {};
  const rushers = rushersFor(call, front, def, losY);
  for (const r of rushers) out[r] = { kind: 'rush' };
  const role = (slot: string) => front.slots.find(s => s.slot === slot)!.role;
  const at = (slot: string) => def.find(a => a.slot === slot);
  const free = () => def.filter(a => !(a.slot in out));
  const strong = strongSide(off, losY);
  const bySide = (l: Landmark, r: Landmark, y: number): Landmark => (y < losY ? l : r);
  const recs = off.filter(a => (ELIGIBLE as readonly string[]).includes(a.slot));
  const rankOf = (rank: string) => recs.find(r => ranks[r.slot] === rank);
  const manned = new Set<string>();
  const man = (d: string, rec: Alignment | undefined) => { if (rec && at(d) && !(d in out) && !manned.has(rec.slot)) { out[d] = { kind: 'man', target: rec.slot }; manned.add(rec.slot); } };
  /** Give a landmark to a slot; if that player rushes or is absent, the nearest free safety, then any free non-lineman, takes it. */
  const put = (slot: string, landmark: Landmark) => {
    if (at(slot) && !(slot in out)) { out[slot] = { kind: 'zone', landmark }; return; }
    const ref = at(slot) ?? { x: 10, y: losY };
    const sub = free().filter(d => role(d.slot) !== 'DL').sort((a, b) => (role(a.slot) === 'S' ? 0 : 1) - (role(b.slot) === 'S' ? 0 : 1) || Math.hypot(a.x - ref.x, a.y - ref.y) - Math.hypot(b.x - ref.x, b.y - ref.y))[0];
    if (sub) out[sub.slot] = { kind: 'zone', landmark };
  };
  /** Remaining receivers, hardest to cover first (wide before tight before backs), to the nearest suitable free defender. */
  const manTheRest = (allowFs: boolean) => {
    // A spy is chosen first when enough free defenders remain to cover every unmanned receiver.
    if (call.spy) {
      const lb = free().filter(d => role(d.slot) === 'LB').sort((a, b) => Math.abs(a.y - losY) - Math.abs(b.y - losY))[0];
      const left = recs.filter(r => !manned.has(r.slot)).length, avail = free().filter(d => d.slot !== 'FS' || allowFs).length;
      if (lb && avail - 1 >= left) out[lb.slot] = { kind: 'spy', target: 'QB' };
    }
    const rest = recs.filter(r => !manned.has(r.slot)).sort((a, b) => (ranks[a.slot] === 'B' ? 1 : 0) - (ranks[b.slot] === 'B' ? 1 : 0) || Math.abs(b.y - losY) - Math.abs(a.y - losY));
    for (const r of rest) {
      const cands = free().filter(d => (d.slot !== 'FS' || allowFs));
      const best = cands.sort((a, b) => Math.hypot(a.x - r.x, a.y - r.y) * (role(a.slot) === 'DL' ? 3 : 1) - Math.hypot(b.x - r.x, b.y - r.y) * (role(b.slot) === 'DL' ? 3 : 1))[0];
      if (best) man(best.slot, r);
    }
  };
  const finish = () => {
    for (const d of free()) out[d.slot] = role(d.slot) === 'LB' || role(d.slot) === 'EDGE' ? { kind: 'robber' } : { kind: 'zone', landmark: 'hookM' };
    if (call.spy && !Object.values(out).some(c => c.kind === 'spy')) {
      const lbs = def.filter(d => role(d.slot) === 'LB' && out[d.slot]?.kind !== 'rush' && out[d.slot]?.kind !== 'man').sort((a, b) => Math.abs(a.y - losY) - Math.abs(b.y - losY));
      if (lbs[0]) out[lbs[0].slot] = { kind: 'spy', target: 'QB' };
    }
    return out;
  };

  if (call.shell === 'c0' || call.shell === 'c1') {
    if (call.shell === 'c1') put('FS', 'deepM');
    man('CB1', rankOf('L1')); man('CB2', rankOf('R1'));
    if (at('NB')) man('NB', rankOf(`${strong < 0 ? 'L' : 'R'}2`) ?? rankOf(`${strong < 0 ? 'R' : 'L'}2`));
    manTheRest(call.shell === 'c0');
    return finish();
  }
  const fs = at('FS'), fsY = fs?.y ?? losY;
  const halves = () => { const a = bySide('deepHalfL', 'deepHalfR', fsY); put('FS', a); put('SS', a === 'deepHalfL' ? 'deepHalfR' : 'deepHalfL'); };
  if (call.shell === 'c2man') {
    halves();
    man('CB1', rankOf('L1')); man('CB2', rankOf('R1'));
    manTheRest(false);
    return finish();
  }
  const weakL = strong > 0;
  if (call.shell === 'c3') {
    put('CB1', 'deepL'); put('CB2', 'deepR');
    if (call.rotate === 'weak') { put('SS', 'deepM'); put('FS', weakL ? 'curlL' : 'curlR'); } else put('FS', 'deepM');
  } else if (call.shell === 'c2' || call.shell === 'tampa2') {
    put('CB1', 'flatL'); put('CB2', 'flatR'); halves();
    if (call.shell === 'tampa2') {
      const mike = free().filter(d => role(d.slot) === 'LB').sort((a, b) => Math.abs(a.y - losY) - Math.abs(b.y - losY))[0];
      if (mike) out[mike.slot] = { kind: 'zone', landmark: 'deepHole' };
    }
  } else if (call.shell === 'c6') {
    // Quarter-quarter-half: strong corner and strong safety play quarters; the weak safety plays half; the weak corner sits in the flat.
    if (weakL) { put('CB2', 'quarterR1'); put('SS', 'quarterR2'); put('FS', 'deepHalfL'); put('CB1', 'flatL'); }
    else { put('CB1', 'quarterL1'); put('SS', 'quarterL2'); put('FS', 'deepHalfR'); put('CB2', 'flatR'); }
  } else {
    put('CB1', 'quarterL1'); put('CB2', 'quarterR1');
    const a = bySide('quarterL2', 'quarterR2', fsY); put('FS', a); put('SS', a === 'quarterL2' ? 'quarterR2' : 'quarterL2');
  }
  const taken = new Set(Object.values(out).flatMap(c => (c.kind === 'zone' ? [c.landmark] : [])));
  const under = free().sort((a, b) => a.y - b.y);
  const patterns: Record<number, Landmark[]> = {
    1: ['hookM'], 2: ['hookL', 'hookR'], 3: ['curlL', 'hookM', 'curlR'],
    4: ['curlL', 'hookL', 'hookR', 'curlR'], 5: ['flatL', 'hookL', 'hookM', 'hookR', 'flatR'], 6: ['flatL', 'curlL', 'hookL', 'hookR', 'curlR', 'flatR'],
  };
  // Prefer the pattern with no landmark already taken (a corner or safety may already hold a flat or curl).
  let pat = patterns[under.length] ?? [];
  if (pat.some(l => taken.has(l))) {
    const pool = (['flatL', 'curlL', 'hookL', 'hookM', 'hookR', 'curlR', 'flatR'] as Landmark[]).filter(l => !taken.has(l)), n = under.length;
    pat = n >= pool.length ? pool : Array.from({ length: n }, (_, i) => pool[n === 1 ? Math.floor(pool.length / 2) : Math.round(i * (pool.length - 1) / (n - 1))]);
  }
  pat.forEach((l, i) => { out[under[i].slot] = { kind: 'zone', landmark: l }; });
  return finish();
}
