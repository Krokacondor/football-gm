import type { Alignment } from '../playbook/align.js';
import { ELIGIBLE, strongSide } from '../playbook/align.js';
import type { DefenseCall, Front } from '../playbook/schema.js';
import { rushersFor } from './protection.js';

export type Landmark = 'deepL' | 'deepM' | 'deepR' | 'deepHalfL' | 'deepHalfR' | 'quarterL1' | 'quarterL2' | 'quarterR2' | 'quarterR1'
  | 'flatL' | 'flatR' | 'curlL' | 'curlR' | 'hookL' | 'hookR' | 'hookM';
export type CoverAssignment = { kind: 'man'; target: string } | { kind: 'zone'; landmark: Landmark } | { kind: 'rush' } | { kind: 'spy'; target: 'QB' } | { kind: 'robber' };

/** x = depth, y = lateral offset from the middle of the field (blended with the ball position at use). lo/hi bound deep areas. */
export const LANDMARKS: Record<Landmark, { x: number; y: number; lo?: number; hi?: number }> = {
  deepL: { x: 17, y: -18, lo: -30, hi: -9 }, deepM: { x: 19, y: 0, lo: -9, hi: 9 }, deepR: { x: 17, y: 18, lo: 9, hi: 30 },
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
  const free = () => def.filter(a => !(a.slot in out));
  const strong = strongSide(off, losY);
  const bySide = (l: Landmark, r: Landmark, y: number): Landmark => (y < losY ? l : r);

  if (call.shell === 'c0' || call.shell === 'c1') {
    if (call.shell === 'c1') out.FS = { kind: 'zone', landmark: 'deepM' };
    const recs = off.filter(a => (ELIGIBLE as readonly string[]).includes(a.slot));
    const rankOf = (rank: string) => recs.find(r => ranks[r.slot] === rank);
    const manned = new Set<string>();
    const man = (d: string, rec: Alignment | undefined) => { if (rec && !(d in out) && !manned.has(rec.slot)) { out[d] = { kind: 'man', target: rec.slot }; manned.add(rec.slot); } };
    man('CB1', rankOf('L1')); man('CB2', rankOf('R1'));
    if (front.slots.some(s => s.slot === 'NB')) man('NB', rankOf(`${strong < 0 ? 'L' : 'R'}2`) ?? rankOf(`${strong < 0 ? 'R' : 'L'}2`));
    // Remaining receivers, hardest to cover first (wide before tight before backs), to the nearest suitable defender.
    const rest = recs.filter(r => !manned.has(r.slot)).sort((a, b) => (ranks[a.slot] === 'B' ? 1 : 0) - (ranks[b.slot] === 'B' ? 1 : 0) || Math.abs(b.y - losY) - Math.abs(a.y - losY));
    for (const r of rest) {
      const cands = free().filter(d => d.slot !== 'FS' || call.shell === 'c0');
      const pool = cands.length ? cands : def.filter(d => d.slot === 'FS' && out.FS?.kind !== 'man');
      const best = pool.sort((a, b) => Math.hypot(a.x - r.x, a.y - r.y) * (role(a.slot) === 'DL' ? 3 : 1) - Math.hypot(b.x - r.x, b.y - r.y) * (role(b.slot) === 'DL' ? 3 : 1))[0];
      if (best) { delete out[best.slot]; man(best.slot, r); }
    }
    for (const d of free()) out[d.slot] = role(d.slot) === 'LB' || role(d.slot) === 'EDGE' ? { kind: 'robber' } : { kind: 'zone', landmark: 'hookM' };
    return out;
  }

  const fs = def.find(a => a.slot === 'FS')!, ss = def.find(a => a.slot === 'SS');
  if (call.shell === 'c3') {
    out.CB1 = { kind: 'zone', landmark: 'deepL' }; out.CB2 = { kind: 'zone', landmark: 'deepR' }; out.FS = { kind: 'zone', landmark: 'deepM' };
  } else if (call.shell === 'c2') {
    out.CB1 = { kind: 'zone', landmark: 'flatL' }; out.CB2 = { kind: 'zone', landmark: 'flatR' };
    out.FS = { kind: 'zone', landmark: bySide('deepHalfL', 'deepHalfR', fs.y) }; if (ss) out.SS = { kind: 'zone', landmark: bySide('deepHalfL', 'deepHalfR', fs.y) === 'deepHalfL' ? 'deepHalfR' : 'deepHalfL' };
  } else {
    out.CB1 = { kind: 'zone', landmark: 'quarterL1' }; out.CB2 = { kind: 'zone', landmark: 'quarterR1' };
    out.FS = { kind: 'zone', landmark: bySide('quarterL2', 'quarterR2', fs.y) }; if (ss) out.SS = { kind: 'zone', landmark: bySide('quarterL2', 'quarterR2', fs.y) === 'quarterL2' ? 'quarterR2' : 'quarterL2' };
  }
  const under = free().sort((a, b) => a.y - b.y);
  const patterns: Record<number, Landmark[]> = {
    1: ['hookM'], 2: ['hookL', 'hookR'], 3: call.shell === 'c3' ? ['curlL', 'hookM', 'curlR'] : ['curlL', 'hookM', 'curlR'],
    4: ['curlL', 'hookL', 'hookR', 'curlR'], 5: ['flatL', 'hookL', 'hookM', 'hookR', 'flatR'], 6: ['flatL', 'curlL', 'hookL', 'hookR', 'curlR', 'flatR'],
  };
  (patterns[under.length] ?? []).forEach((l, i) => { out[under[i].slot] = { kind: 'zone', landmark: l }; });
  return out;
}
