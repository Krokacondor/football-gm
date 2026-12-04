import { FAKE_AIM, slotRole, type Formation, type OffensePlay } from '../schema.js';
import { offenseFits } from '../situations.js';
import type { Needs, PassConcept, Role, RunConceptDef } from './concepts.js';

const BACKFIELD_X = -3;
/** Receiver roles for a formation: S1.. = widest strong (+y) receivers, W1.. weak; B = RB (else FB) in the backfield; B2 = FB with an RB; TE = TEs nearest the ball. */
export function resolveRoles(f: Formation): Partial<Record<Role, string>> {
  const out: Partial<Record<Role, string>> = {};
  const role = (s: string) => slotRole(s);
  const inBackfield = (s: { slot: string; x: number }) => (role(s.slot) === 'RB' || role(s.slot) === 'FB') && s.x < BACKFIELD_X;
  const recv = f.slots.filter(s => ['WR', 'TE', 'RB', 'FB'].includes(role(s.slot)) && !inBackfield(s));
  recv.filter(s => s.y > 0).sort((a, b) => b.y - a.y).slice(0, 3).forEach((s, i) => { out[`S${i + 1}` as Role] = s.slot; });
  recv.filter(s => s.y < 0).sort((a, b) => a.y - b.y).slice(0, 2).forEach((s, i) => { out[`W${i + 1}` as Role] = s.slot; });
  const backs = f.slots.filter(inBackfield), rb = backs.find(s => s.slot === 'RB'), fb = backs.find(s => s.slot === 'FB');
  if (rb) { out.B = 'RB'; if (fb) out.B2 = 'FB'; } else if (fb) out.B = 'FB';
  f.slots.filter(s => role(s.slot) === 'TE').sort((a, b) => Math.abs(a.y) - Math.abs(b.y)).slice(0, 2).forEach((s, i) => { out[i === 0 ? 'TE' : 'TE2'] = s.slot; });
  return out;
}

function meets(f: Formation, n: Needs, roles: Partial<Record<Role, string>>): boolean {
  if (n.back && roles.B !== 'RB') return false;
  if (n.back === false && roles.B) return false;
  if (n.fb && !(roles.B2 === 'FB' || roles.B === 'FB')) return false;
  if (n.under && !f.under) return false;
  if (n.gun && f.under) return false;
  if (n.backWeak && !(f.slots.find(s => s.slot === roles.B)!.y < 0)) return false;
  if (n.families && !n.families.includes(f.family)) return false;
  if (n.only && !n.only.includes(f.family)) return false;
  return true;
}
const hash = (s: string) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };
/** Candidate formations in plan order: needs.families order, then formation id rotated by a stable hash of the concept (spreads usage). */
function ordered(forms: Formation[], id: string, n: Needs): Formation[] {
  const byId = [...forms].sort((a, b) => a.id.localeCompare(b.id)), k = byId.length ? hash(id) % byId.length : 0;
  const rot = [...byId.slice(k), ...byId.slice(0, k)], rank = new Map(rot.map((f, i) => [f.id, i]));
  const fam = (f: Formation) => (n.families ? n.families.indexOf(f.family) : 0);
  return rot.sort((a, b) => fam(a) - fam(b) || rank.get(a.id)! - rank.get(b.id)!);
}

export function passPlay(c: PassConcept, f: Formation): OffensePlay | null {
  const roles = resolveRoles(f);
  if (!meets(f, c.needs, roles)) return null;
  if (c.playAction && roles.B !== 'RB') return null;
  const routes: NonNullable<OffensePlay['routes']> = {}, used = new Set<string>();
  for (const [role, r] of Object.entries(c.routes) as [Role, { route: PassConcept['routes'][Role] & object }['route']][]) {
    const slot = roles[role]; if (!slot) continue;
    if (used.has(slot)) return null;
    used.add(slot); routes[slot] = r;
  }
  const reads: string[] = [];
  for (const role of c.reads) { const slot = roles[role]; if (!slot || !routes[slot]) return null; reads.push(slot); }
  // A concept's primary is written for a receiver: when the formation puts a tight end in that receiver role and a wide receiver
  // is the next look, the wide receiver becomes the primary. Concepts written for the tight end (role TE) keep him first (plan E).
  if (c.reads[0] !== 'TE' && c.reads[0] !== 'TE2' && reads.length > 1 && slotRole(reads[0]) === 'TE' && slotRole(reads[1]) === 'WR') [reads[0], reads[1]] = [reads[1], reads[0]];
  // A tight end who is not one of the first two looks stays in to protect when three other receivers run routes (NFL tight ends
  // run routes on about 70% of their pass snaps). Screens, vertical concepts (his seam is the concept) and concepts written for him keep his route (plan E).
  const teConcept = ['TE', 'TE2'].includes(c.reads[0]) || ['TE', 'TE2'].includes(c.reads[1] ?? '');
  if (!c.screen && !teConcept && c.family !== 'vertical' && Object.keys(routes).filter(s => slotRole(s) !== 'TE').length >= 3)
    for (const te of Object.keys(routes).filter(s => slotRole(s) === 'TE')) {
      const i = reads.indexOf(te);
      if (i < 0 || i > 1) { delete routes[te]; if (i >= 0) reads.splice(i, 1); }
    }
  // A back with a route is the last look of every progression: a checkdown nobody reads is only a decoy (plan E).
  // It comes no later than the fourth look: two or three receivers, then the checkdown.
  for (const slot of ['RB', 'FB']) {
    if (!routes[slot]) continue;
    const i = reads.indexOf(slot); if (i >= 0 && i <= 3) continue;
    if (i >= 0) reads.splice(i, 1);
    reads.splice(Math.min(3, reads.length), 0, slot);
  }
  if (Object.keys(routes).length < 2) return null;
  const screen = c.screen ? { target: roles[c.screen.role]!, kind: c.screen.kind, release: c.screen.release ?? (c.screen.kind === 'wr' ? 0 : 0.9) } : undefined;
  if (c.screen && !screen?.target) return null;
  if (c.screen?.kind === 'wr' && slotRole(screen!.target) !== 'WR') return null;   // a bubble or tunnel needs a wide receiver (plan E)
  const p: OffensePlay = { id: `${f.id}/${c.id}`, name: `${f.name}, ${c.name}`, formationId: f.id, kind: 'pass', routes, reads, protection: c.protection ?? 'slide',
    dropSteps: f.under ? c.dropSteps : 0, tags: [...c.tags], conceptId: c.id, family: c.family, personnel: f.personnel, beats: [...c.beats], fits: [] };
  if (c.playAction) p.playAction = { ...c.playAction };
  if (screen) p.screen = screen;
  p.fits = offenseFits(p, f);
  return p;
}

export function runPlay(c: RunConceptDef, f: Formation): OffensePlay | null {
  const roles = resolveRoles(f);
  if (!meets(f, c.needs, roles)) return null;
  if (c.carrier === 'RB' && roles.B !== 'RB') return null;
  if (c.carrier === 'FB' && !(roles.B === 'FB' || roles.B2 === 'FB')) return null;
  const mag = FAKE_AIM[c.scheme], aimY = c.side === 'strong' ? mag : c.side === 'weak' ? -mag : 0.3;
  const p: OffensePlay = { id: `${f.id}/${c.id}`, name: `${f.name}, ${c.name}`, formationId: f.id, kind: 'run', run: { concept: c.scheme, carrier: c.carrier, aimY },
    dropSteps: 0, tags: c.family === 'shortYardage' ? ['shortYardage'] : [], conceptId: c.id, family: c.family, personnel: f.personnel, beats: [...c.beats], fits: [] };
  p.fits = offenseFits(p, f);
  return p;
}

const DEFAULT_MAX = { run: 5, shortYardage: 3 } as Record<string, number>;
/** Compose every concept with its first maxForms compatible formations. */
export function buildOffense(forms: Formation[], pass: PassConcept[], runs: RunConceptDef[], defaultMax = 3): OffensePlay[] {
  const out: OffensePlay[] = [];
  for (const c of [...pass, ...runs]) {
    const max = c.maxForms ?? DEFAULT_MAX[c.family] ?? defaultMax;
    let n = 0;
    for (const f of ordered(forms, c.id, c.needs)) {
      if (n >= max) break;
      const p = 'scheme' in c ? runPlay(c, f) : passPlay(c, f);
      if (p) { out.push(p); n++; }
    }
  }
  return out;
}
