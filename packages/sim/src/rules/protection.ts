import type { Alignment } from '../playbook/align.js';
import type { DefenseCall, Front, OffensePlay } from '../playbook/schema.js';

export interface BlockAssignment {
  blocker: string; kind: 'pass' | 'help' | 'run' | 'double' | 'pull' | 'lead' | 'stalk';
  target?: string; climbTo?: string; dir?: [number, number]; path?: [number, number][];
  /** Draws: pass-set until this time, then run-block. */
  setUntil?: number;
}
const OL = ['LT', 'LG', 'C', 'RG', 'RT'];

/** Which defenders rush: down linemen, then stand-up edges (weak side first), then blitzers by token, up to call.rush. */
export function rushersFor(call: DefenseCall, front: Front, def: Alignment[], losY: number): string[] {
  const at = (slot: string) => def.find(a => a.slot === slot)!;
  const role = (r: string) => front.slots.filter(s => s.role === r);
  const has = (slot: string) => front.slots.some(s => s.slot === slot);
  let dl = role('DL').map(s => s.slot);
  if (call.drop) {
    const side = call.drop === 'strongEnd' ? 'strong' : 'weak';
    const ends = role('DL').filter(s => s.side === side).map(s => s.slot);
    const drop = ends.sort((a, b) => Math.abs(at(b).y - losY) - Math.abs(at(a).y - losY))[0];
    dl = dl.filter(s => s !== drop);
  }
  const edges = role('EDGE').sort((a, b) => (a.side === 'weak' ? -1 : 1) - (b.side === 'weak' ? -1 : 1)).map(s => s.slot);
  const out = [...dl];
  for (const e of edges) if (out.length < call.rush) out.push(e);
  const lbs = role('LB').map(s => s.slot).sort((a, b) => Math.abs(at(a).y - losY) - Math.abs(at(b).y - losY));
  const strongCb = () => { const ss = has('SS') ? at('SS').y : losY + 1; return ss < losY ? 'CB1' : 'CB2'; };
  for (const token of call.blitzers) {
    if (out.length >= call.rush) break;
    const pick = token === 'LB' ? lbs.find(s => !out.includes(s)) : token === 'NB' ? role('NB')[0]?.slot : token === 'DB' ? role('DB')[0]?.slot
      : token === 'CB' ? strongCb() : has(token) ? token : undefined;
    if (pick && !out.includes(pick)) out.push(pick);
  }
  const extra = [...lbs, ...edges, ...role('NB').map(s => s.slot), ...role('DB').map(s => s.slot), ...(has('SS') ? ['SS'] : [])];
  for (const s of extra) { if (out.length >= call.rush) break; if (!out.includes(s)) out.push(s); }
  return out.slice(0, call.rush);
}

/** Slide-style protection: linemen take rushers in left-to-right order; spare linemen help; the back picks up a sixth. */
export function protectionRules(play: OffensePlay, off: Alignment[], def: Alignment[], rushers: string[]): BlockAssignment[] {
  const at = (slot: string, list: Alignment[]) => list.find(a => a.slot === slot)!;
  const line = OL.map(s => at(s, off)).sort((a, b) => a.y - b.y);
  const rush = rushers.map(s => at(s, def)).sort((a, b) => a.y - b.y);
  const out: BlockAssignment[] = [];
  const taken = new Set<string>();
  // Optimal monotone matching of linemen to rushers by lateral distance (dynamic programming over sorted lists).
  const n = line.length, m = rush.length, cost: number[][] = Array.from({ length: n + 1 }, () => Array(m + 1).fill(Infinity)), pick: boolean[][] = Array.from({ length: n + 1 }, () => Array(m + 1).fill(false));
  cost[0][0] = 0;
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
    if (i === 0 && j === 0) continue;
    const skipL = i > 0 ? cost[i - 1][j] : Infinity, skipR = j > 0 ? cost[i][j - 1] + 50 : Infinity, match = i > 0 && j > 0 ? cost[i - 1][j - 1] + Math.abs(line[i - 1].y - rush[j - 1].y) : Infinity;
    cost[i][j] = Math.min(skipL, skipR, match); pick[i][j] = match <= skipL && match <= skipR;
  }
  for (let i = n, j = m; i > 0 || j > 0;) {
    if (i > 0 && j > 0 && pick[i][j]) { out.push({ blocker: line[i - 1].slot, kind: 'pass', target: rush[j - 1].slot }); taken.add(rush[j - 1].slot); i--; j--; }
    else if (i > 0 && cost[i][j] === cost[i - 1][j]) i--; else j--;
  }
  // Extra protectors: every eligible player without a route stays in and takes the nearest free rusher;
  // then (plan B) the back gives up his route to pick up one more if a rusher is still free.
  const stayIn = off.filter(a => a.slot !== 'QB' && !OL.includes(a.slot) && !play.routes?.[a.slot]);
  const back = off.find(a => a.slot === 'RB') ?? off.find(a => a.slot === 'FB');
  const protectors = [...stayIn, ...(back && !stayIn.includes(back) ? [back] : [])];
  for (const pr of protectors) {
    const free = rush.filter(r => !taken.has(r.slot));
    if (!free.length) { if (stayIn.includes(pr)) out.push({ blocker: pr.slot, kind: 'help', target: rush.sort((a, b) => Math.abs(a.y - pr.y) - Math.abs(b.y - pr.y))[0]?.slot }); continue; }
    const r = free.sort((a, b) => Math.abs(a.y - pr.y) - Math.abs(b.y - pr.y))[0];
    out.push({ blocker: pr.slot, kind: 'pass', target: r.slot }); taken.add(r.slot);
  }
  for (const l of line) if (!out.some(b => b.blocker === l.slot)) {
    const near = rush.filter(r => taken.has(r.slot)).sort((a, b) => Math.abs(a.y - l.y) - Math.abs(b.y - l.y))[0];
    out.push({ blocker: l.slot, kind: 'help', target: near?.slot });
  }
  return out;
}
