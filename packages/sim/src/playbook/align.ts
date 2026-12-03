import { slotRole, type DefenseCall, type Formation, type Front, type FrontSide } from './schema.js';

export interface Alignment { slot: string; x: number; y: number }
export const ELIGIBLE = ['X', 'Z', 'H', 'H2', 'H3', 'Y', 'Y2', 'Y3', 'RB', 'FB'] as const;
const BACKS = ['RB', 'FB'];
const WIDE = 12, SPACING = 3, EDGE = 25.5;

/** Inside players shift with the ball (hash); wide receivers keep their field position, with spacing outside inner players. */
export function alignOffense(f: Formation, losY: number): Alignment[] {
  const inner = f.slots.filter(s => Math.abs(s.y) < WIDE).map(s => ({ slot: s.slot, x: s.x, y: s.y + losY }));
  const wide = f.slots.filter(s => Math.abs(s.y) >= WIDE).map(s => {
    const sign = Math.sign(s.y), sameSide = inner.filter(i => Math.sign(i.y - losY) === sign || (i.y - losY === 0 && false));
    const extreme = sameSide.length ? (sign > 0 ? Math.max(...sameSide.map(i => i.y)) : Math.min(...sameSide.map(i => i.y))) : losY;
    let y = sign > 0 ? Math.max(s.y, extreme + SPACING) : Math.min(s.y, extreme - SPACING);
    y = Math.max(-EDGE, Math.min(EDGE, y));
    return { slot: s.slot, x: s.x, y };
  });
  const order = new Map(f.slots.map((s, i) => [s.slot, i]));
  return [...inner, ...wide].sort((a, b) => order.get(a.slot)! - order.get(b.slot)!);
}

/** 'L1' = widest receiver on the offense's left, 'R2' = second widest on the right, 'B' = backfield. */
export function receiverRanks(off: Alignment[], losY: number): Record<string, string> {
  const out: Record<string, string> = {};
  const recv = off.filter(a => (ELIGIBLE as readonly string[]).includes(a.slot) && !BACKS.includes(a.slot));
  for (const side of [-1, 1]) {
    recv.filter(a => (a.y < losY ? -1 : 1) === side).sort((a, b) => Math.abs(b.y - losY) - Math.abs(a.y - losY))
      .forEach((a, i) => { out[a.slot] = `${side < 0 ? 'L' : 'R'}${i + 1}`; });
  }
  for (const a of off) if (BACKS.includes(a.slot)) out[a.slot] = 'B';
  return out;
}

/** +1 when the formation's strength is to the offense's right. More receivers wins; ties go to the tight end, then right. */
export function strongSide(off: Alignment[], losY: number): 1 | -1 {
  const recv = off.filter(a => (ELIGIBLE as readonly string[]).includes(a.slot) && !BACKS.includes(a.slot));
  const left = recv.filter(a => a.y < losY).length, right = recv.length - left;
  if (left !== right) return left > right ? -1 : 1;
  const te = off.find(a => a.slot === 'Y');
  return te && te.y < losY ? -1 : 1;
}

function techniqueY(tech: number, s: number, off: Alignment[], losY: number): number {
  const get = (slot: string) => off.find(a => a.slot === slot)!.y;
  if (s === 0) return get('C');
  const g = get(s < 0 ? 'LG' : 'RG'), t = get(s < 0 ? 'LT' : 'RT');
  const te = off.find(a => slotRole(a.slot) === 'TE' && a.x > -1.1 && Math.sign(a.y - losY) === s && Math.abs(a.y - t) < 3.5);
  switch (tech) {
    case 0: return get('C');
    case 1: return (get('C') + g) / 2;
    case 2: return g;
    case 3: return g + s * 0.9;
    case 4: return t;
    case 5: return t + s * 0.9;
    case 6: return te ? te.y : t + s * 1.8;
    case 7: return te ? te.y - s * 0.8 : t + s * 1.4;
    default: return te ? te.y + s * 1.1 : t + s * 2.6;
  }
}

export function alignDefense(front: Front, call: DefenseCall, off: Alignment[], ranks: Record<string, string>, losY: number): Alignment[] {
  const strong = strongSide(off, losY);
  const sideSign = (side: FrontSide): number => side === 'left' ? -1 : side === 'right' ? 1 : side === 'strong' ? strong : side === 'weak' ? -strong : 0;
  const bySlot = (rank: string) => { const slot = Object.keys(ranks).find(k => ranks[k] === rank); return slot ? off.find(a => a.slot === slot) : undefined; };
  const sKey = strong < 0 ? 'L' : 'R', wKey = strong < 0 ? 'R' : 'L';
  const te = off.find(a => a.slot === 'Y');
  const clampY = (y: number) => Math.max(-EDGE, Math.min(EDGE, y));
  const out: Alignment[] = [];
  for (const s of front.slots) {
    if (s.role === 'DL' || s.role === 'EDGE' || s.role === 'LB' || (s.role === 'S' && s.depth > 0)) {
      out.push({ slot: s.slot, x: Math.max(0.9, s.depth), y: clampY(techniqueY(s.technique, sideSign(s.side), off, losY)) });
    } else if (s.slot === 'CB1' || s.slot === 'CB2') {
      const rec = bySlot(s.slot === 'CB1' ? 'L1' : 'R1'), sign = s.slot === 'CB1' ? -1 : 1;
      const depth = call.press || call.shell === 'c0' ? 1.2 : call.shell === 'c1' || call.shell === 'c2man' ? 5 : 7;
      out.push({ slot: s.slot, x: depth, y: clampY(rec ? rec.y + sign * 1 : losY + sign * 18) });
    } else if (s.role === 'NB') {
      const rec = bySlot(`${sKey}2`) ?? bySlot(`${wKey}2`);
      if (rec) out.push({ slot: s.slot, x: 5.5, y: clampY(rec.y - Math.sign(rec.y - losY) * 0.8) });
      else out.push({ slot: s.slot, x: 5, y: clampY((te ? te.y : losY + strong * 5) + strong * 2.5) });
    } else if (s.role === 'DB') {
      const rec = bySlot(`${sKey}3`) ?? bySlot(`${wKey}3`);
      if (rec) out.push({ slot: s.slot, x: 6, y: clampY(rec.y - Math.sign(rec.y - losY) * 0.8) });
      else out.push({ slot: s.slot, x: 9, y: clampY(losY) });
    } else {
      const fs = s.slot === 'FS';
      let x: number, y: number;
      if (call.shell === 'c2' || call.shell === 'c4' || call.shell === 'c6' || call.shell === 'tampa2' || call.shell === 'c2man') { x = 12.5; y = losY * 0.5 + (fs ? -strong : strong) * 9; }
      else if (call.shell === 'c0') { x = fs ? 8 : 7; y = losY + (fs ? -strong : strong) * 6; }
      else { x = fs ? 14 : 8.5; y = fs ? losY * 0.3 : (te && Math.sign(te.y - losY) === strong ? te.y + strong * 2.5 : losY + strong * 7); }
      if (front.group === 'goalLine') x = Math.min(x, 5);
      out.push({ slot: s.slot, x, y: clampY(y) });
    }
  }
  return out;
}
