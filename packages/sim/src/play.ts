import { createRng } from '@fgm/core';
import type { SituationTag, Team } from '@fgm/people';
import { defenseLineup, makeActor, offenseLineup, type Actor } from './actors.js';
import { CheckLog, type Check } from './checks.js';
import { DT, MAX_PLAY_SECONDS } from './constants.js';
import { stepWorld, type World } from './engine.js';
import { alignDefense, alignOffense, receiverRanks, type Alignment } from './playbook/align.js';
import { frontOf } from './playbook/core.js';
import { mirrorFormation, type DefenseCall, type Library, type OffensePlay } from './playbook/schema.js';
import type { Flag } from './game/penalties.js';
import { effective, type Wind } from './ratings.js';
import { setupPlay } from './setup.js';
import { foulCheck } from './game/penalties.js';
import type { PreSnap } from './presnap/index.js';
import { adjustAt, moverAt } from './presnap/motion.js';
import { DB_ROLES, disguisedSpot } from './presnap/disguise.js';

export interface PlayInput {
  offense: Team; defense: Team; play: OffensePlay; call: DefenseCall;
  /** Run the play mirrored (to the offense's left). */
  flip: boolean;
  /** Offense's yard line, 1..99 measured from its own goal line. */
  losX: number;
  /** Ball's lateral position: a hash (±3.08) or between them. */
  losY: number;
  down: 1 | 2 | 3 | 4; distance: number;
  fatigue: ReadonlyMap<string, number>; library: Library; seed: number;
  /** Extra situation tags (e.g. 'road' for the visiting offense). */
  tags?: SituationTag[];
  /** Wind relative to the offense (mph). */
  wind?: Wind;
  /** What was settled before the snap (motion, disguise, reads, audibles); replayed, never re-rolled. */
  presnap?: PreSnap;
  /** Players who can't play (injured): the lineups skip them. */
  unavailable?: ReadonlySet<string>;
  /** Crowd noise against the offense, 0..1 (the home crowd when the visitors have the ball). */
  crowd?: number;
}
export interface Frame { t: number; pos: Float32Array; ball: [number, number, number]; holder: number }
export type PlayEnd = 'tackle' | 'outOfBounds' | 'touchdown' | 'incomplete' | 'interception' | 'fumble' | 'sack' | 'throwaway' | 'timeout';
export interface PlayOutcome {
  end: PlayEnd; yards: number; spotX: number; possessionChange: boolean;
  ballCarrier?: string; passer?: string; target?: string; tackler?: string;
  /** Who scored, when someone did (a defensive touchdown after a turnover is 'defense'). */
  scoredBy?: 'offense' | 'defense';
  /** The offense's carrier was downed in (or ran out the back of) his own end zone. */
  safety?: boolean;
  /** After a change of possession: the new offense's yard line. */
  returnSpot?: number;
  /** An interception downed in the end zone. */
  touchback?: boolean;
  stats: { rushAtt?: string; passAtt?: string; completion?: boolean; sack?: boolean; int?: string; fumbleLost?: boolean; passYards?: number };
}
export interface PlayResult {
  actors: Actor[]; frames: Frame[]; events: { t: number; kind: string; actor?: string }[]; checks: Check[];
  outcome: PlayOutcome; deadAt: number; fatigueGain: Record<string, number>;
  /** Fouls flagged during the play (enforcement is the game's job). */
  flags: Flag[];
}

const PRE_SNAP = 1.2, PRE_SNAP_MOTION = 2.2, POST_WHISTLE = 1.4;
const LINEMEN = new Set(['OT', 'OG', 'C', 'IDL', 'EDGE']);

/** Re-pair pre-snap spots with snap spots so front players (DL, EDGE, LB) keep their order across the field: nobody walks through the formation. */
export function keepSides<T extends { slot: string; x: number; y: number }>(pre: T[], snap: { slot: string; x: number; y: number }[], roleOf: (slot: string) => string | undefined): T[] {
  const out = pre.map(a => ({ ...a }));
  for (const role of ['DL', 'EDGE', 'LB']) {
    const slots = snap.filter(a => roleOf(a.slot) === role && pre.some(p => p.slot === a.slot));
    const from = slots.map(a => pre.find(p => p.slot === a.slot)!).sort((a, b) => a.y - b.y), to = [...slots].sort((a, b) => a.y - b.y);
    to.forEach((a, k) => { const o = out.find(p => p.slot === a.slot)!; o.x = from[k].x; o.y = from[k].y; });
  }
  return out;
}

function situationTags(i: PlayInput): SituationTag[] {
  const t: SituationTag[] = [...(i.tags ?? [])];
  if (i.down === 3) t.push('thirdDown');
  if (i.losX >= 80) t.push('redZone');
  return t;
}

export function buildWorld(i: PlayInput): World {
  const formation0 = i.library.formations.find(f => f.id === i.play.formationId)!;
  const formation = i.flip ? mirrorFormation(formation0) : formation0;
  const motion = i.presnap?.motion ?? null, offPre = alignOffense(formation, i.losY);
  // Motion: the snap alignment has the mover at his new spot; the defense aligns to that, having first aligned to the formation as shown.
  const off = motion ? offPre.map(a => (a.slot === motion.slot ? { slot: a.slot, x: motion.to.x, y: motion.to.y } : a)) : offPre, ranks = receiverRanks(off, i.losY);
  const is34 = 'NT' in i.defense.depth.defense;
  const front = frontOf(i.library, i.call, is34), def = alignDefense(front, i.call, off, ranks, i.losY);
  const preRaw = motion ? alignDefense(front, i.call, offPre, receiverRanks(offPre, i.losY), i.losY) : def;
  // Disguise: the secondary stands in the shell it shows (no more than 8 yd from its real spot) and plays its real coverage from there.
  const shown = i.presnap?.shown ?? null, dbRole = (slot: string) => DB_ROLES.has(front.slots.find(s => s.slot === slot)?.role ?? '');
  const disguise = (real: Alignment[], look: Alignment[]) => real.map(a => (dbRole(a.slot) ? { slot: a.slot, ...disguisedSpot(look.find(l => l.slot === a.slot)!, a) } : a));
  const start = shown ? disguise(def, alignDefense(front, { ...i.call, shell: shown }, off, ranks, i.losY)) : def;
  const defPre0 = shown ? disguise(preRaw, alignDefense(front, { ...i.call, shell: shown }, offPre, receiverRanks(offPre, i.losY), i.losY)) : preRaw;
  // A motion that flips the strength re-sets the front: linemen and linebackers stay on their side and slide (user report: the whole line
  // swapped places). Within each role the pre-motion spots, left to right, go to the snap spots left to right.
  const defPre = motion ? keepSides(defPre0, start, slot => front.slots.find(x => x.slot === slot)?.role) : defPre0;
  const oLine = offenseLineup(i.offense, formation.personnel, i.fatigue, i.unavailable), dLine = defenseLineup(i.defense, front, i.fatigue, i.unavailable);
  const tags = situationTags(i);
  const actors = [
    ...off.map(a => makeActor(oLine.get(a.slot)!, 'O', a.slot, a.x, a.y, i.fatigue.get(oLine.get(a.slot)!.id) ?? 0, tags)),
    ...start.map(a => makeActor(dLine.get(a.slot)!, 'D', a.slot, a.x, a.y, i.fatigue.get(dLine.get(a.slot)!.id) ?? 0, tags)),
  ];
  const w: World = {
    t: 0, rng: createRng(i.seed), actors, byId: new Map(actors.map(a => [a.id, a])), brains: new Map(),
    ball: { mode: 'snap', x: 0, y: i.losY, z: 0.5, holder: null }, log: undefined as unknown as CheckLog, events: [],
    play: i.play, call: i.call, losY: i.losY, tags, blocks: [], hist: new Map(),
    carrier: null, scramble: false, dead: null, deadAt: 0, systems: [],
    shared: { front, ranks, offAlign: off, defAlign: def, goalX: 100 - i.losX, flip: i.flip, formationUnder: formation.under, wind: i.wind, crowd: i.crowd ?? 0,
      presnap: i.presnap, preOff: Object.fromEntries(offPre.map(a => [a.slot, { x: a.x, y: a.y }])), preDef: Object.fromEntries(defPre.map(a => [a.slot, { x: a.x, y: a.y }])) },
  };
  w.log = new CheckLog(() => w.t);
  // Third and fourth down: the line to gain, for the quarterback's reads (plan E task 8).
  if (i.down >= 3) w.shared.toGain = i.distance;
  w.shared.snapPos = Object.fromEntries(actors.map(a => [a.id, { x: a.x, y: a.y }]));
  if (motion) w.byId.get(`O:${motion.slot}`)!.mem.motion = true;
  // The quarterback's pre-snap read: a right read speeds his progression and sharpens his eyes; fooled by a disguise, the opposite.
  const read = i.presnap?.read;
  w.shared.readMul = read ? (read.ok ? 0.85 : shown ? 1.25 : 1) : 1;
  w.shared.noiseMul = read ? (read.ok ? 0.85 : shown ? 1.3 : 1) : 1;
  if (read) w.log.add({ kind: 'recognition', actors: ['O:QB'], inputs: { margin: Math.round(read.margin) }, margin: read.margin, ok: read.ok,
    outcome: read.ok ? `QB reads ${i.call.shell}` : shown ? `QB fooled: shown ${shown}` : 'QB unsure of the coverage' });
  // A defensive alert (film study): right, the defense is a step ahead; wrong, a step behind. Play-action counts as a pass.
  const alert = i.presnap?.defense?.alert;
  if (alert) {
    const actual = i.play.screen ? 'screen' : i.play.kind, correct = alert.kind === actual;
    w.shared.alert = { kind: alert.kind, correct };
    w.log.add({ kind: 'recognition', actors: [alert.player], inputs: {}, ok: correct, outcome: `${alert.player.slice(2)} alerts ${alert.kind}${correct ? '' : ' (wrong)'}` });
  }
  const miss = i.presnap?.protectionMiss;
  if (miss) w.log.add({ kind: 'recognition', actors: ['O:C', `D:${miss}`], inputs: {}, ok: false, outcome: `protection misses the ${miss} blitz` });
  return w;
}

/** Put everyone where they stand at pre-snap time t (t ≤ 0): the motion man on his way, defenders sliding with him; static without motion. */
export function preSnapPose(w: World, t: number): void {
  const m = (w.shared.presnap as PreSnap | undefined)?.motion, snapPos = w.shared.snapPos as Record<string, { x: number; y: number }>;
  if (!m) return;
  const preOff = w.shared.preOff as Record<string, { x: number; y: number }>, preDef = w.shared.preDef as Record<string, { x: number; y: number }>, u = adjustAt(t);
  for (const a of w.actors) {
    const fin = snapPos[a.id];
    if (a.side === 'O' && a.slot === m.slot) { const p = moverAt(m, preOff[a.slot], t); a.x = p.x; a.y = p.y; }
    else if (a.side === 'D' && preDef[a.slot]) { a.x = preDef[a.slot].x + (fin.x - preDef[a.slot].x) * u; a.y = preDef[a.slot].y + (fin.y - preDef[a.slot].y) * u; }
    else { a.x = fin.x; a.y = fin.y; }
  }
}

const snap = (w: World, t: number): Frame => {
  const pos = new Float32Array(44);
  w.actors.forEach((a, k) => { pos[2 * k] = a.x; pos[2 * k + 1] = a.y; });
  return { t: Math.round(t * 1e6) / 1e6, pos, ball: [w.ball.x, w.ball.y, w.ball.z], holder: w.ball.holder ? w.actors.indexOf(w.ball.holder) : -1 };
};

function outcomeOf(w: World, i: PlayInput): PlayOutcome {
  const end = (w.dead ?? 'timeout') as PlayEnd, qb = w.byId.get('O:QB')!;
  const thrown = w.events.some(e => e.kind === 'throw'), threw = thrown || w.events.some(e => e.kind === 'throwaway');
  const c = w.carrier, stats: PlayOutcome['stats'] = {};
  const got = w.events.find(e => e.kind === 'handoff' || e.kind === 'keep');
  if (i.play.kind === 'run' && got?.actor) stats.rushAtt = w.byId.get(got.actor)!.playerId;
  if (w.scramble) stats.rushAtt = qb.playerId;
  if (thrown) stats.passAtt = qb.playerId;
  const target = w.shared.target ? w.byId.get(w.shared.target as string) : undefined;
  let yards = 0, possessionChange = false, endX = 0;
  let scoredBy: PlayOutcome['scoredBy'], safety = false, returnSpot: number | undefined, touchback = false;
  const turnoverKind = w.shared.turnoverKind as 'interception' | 'fumble' | undefined;
  const defHolder = c && c.side === 'D' ? c : end === 'interception' ? w.ball.holder : null;
  if (end === 'incomplete' || end === 'throwaway') { yards = 0; endX = 0; }
  else if (defHolder) {
    // Change of possession: the defense has the ball where its returner went down (offense coordinates).
    possessionChange = true; endX = end === 'touchdown' ? defHolder.x : (defHolder.mem.fp as number | undefined) ?? defHolder.x;
    if (turnoverKind === 'interception') stats.int = defHolder.playerId; else stats.fumbleLost = true;
    const raw = i.losX + endX;
    if (end === 'touchdown') { scoredBy = 'defense'; returnSpot = undefined; }
    else if (defHolder.mem.touchback || raw >= 100) { touchback = true; returnSpot = 20; }
    else returnSpot = Math.max(1, Math.min(99, Math.round(100 - raw)));
  } else {
    const holder = c ?? qb;
    endX = end === 'touchdown' ? 100 - i.losX : (holder.mem.fp as number | undefined) ?? holder.x;   // forward progress (NFL 3-12-1)
    yards = Math.round(endX);
    if (end === 'sack' || (end === 'timeout' && !c)) { stats.sack = true; stats.passAtt = undefined; }
    if (c && c.side === 'O' && w.events.some(e => e.kind === 'catch')) { stats.completion = true; stats.passYards = yards; }
    if (end === 'touchdown') scoredBy = 'offense';
    else if (i.losX + endX <= 0) safety = true;
  }
  const finalEnd: PlayEnd = defHolder && end !== 'touchdown' ? (turnoverKind ?? 'fumble') : end === 'timeout' ? (c ? 'tackle' : 'sack') : end;
  const raw = Math.round(i.losX + endX);
  const spotX = finalEnd === 'touchdown' && !defHolder ? 100 : safety ? Math.min(0, raw) : (finalEnd === 'interception' && raw >= 100) ? 100 : Math.max(1, Math.min(99, raw));
  if (!defHolder && !safety && finalEnd !== 'touchdown' && finalEnd !== 'incomplete' && finalEnd !== 'throwaway') yards = spotX - i.losX;
  if (safety) yards = Math.round(raw) - i.losX;
  // NFL scoring: a passer who scrambles and is brought down (or steps out) behind the line without throwing is sacked.
  const scrambleSack = w.scramble && !threw && !defHolder && (finalEnd === 'tackle' || finalEnd === 'outOfBounds') && yards < 0;
  if (scrambleSack) { stats.sack = true; stats.rushAtt = undefined; }
  const tackler = c?.mem.tackler as string | undefined;
  return { end: scrambleSack ? 'sack' : finalEnd, yards, spotX, possessionChange, ballCarrier: c?.playerId, passer: threw ? qb.playerId : undefined, target: target?.playerId,
    tackler: tackler ? w.byId.get(tackler)?.playerId : undefined, stats, scoredBy, safety: safety || undefined, returnSpot, touchback: touchback || undefined };
}

export function simulatePlay(input: PlayInput): PlayResult {
  const w = buildWorld(input);
  setupPlay(w);
  const motion = input.presnap?.motion;
  if (motion) {
    // Illegal motion (moving toward the line at the snap) or an illegal shift (not set for a second): live-ball fouls on the mover.
    const mover = w.byId.get(`O:${motion.slot}`)!;
    if (!foulCheck(w, 'illegalMotion', mover, 0.012)) foulCheck(w, 'illegalShift', mover, 0.004);
  }
  const frames: Frame[] = [];
  for (let t = -(motion ? PRE_SNAP_MOTION : PRE_SNAP); t < -1e-9; t += DT) { preSnapPose(w, t); frames.push(snap(w, t)); }
  preSnapPose(w, 0);
  const sprint = new Map<string, number>();
  while (!w.dead && w.t < MAX_PLAY_SECONDS) {
    stepWorld(w);
    for (const a of w.actors) if (Math.hypot(a.vx, a.vy) > a.lim.vmax * 0.8) sprint.set(a.id, (sprint.get(a.id) ?? 0) + DT);
    frames.push(snap(w, w.t - DT));
  }
  if (!w.dead) { w.dead = 'timeout'; w.deadAt = Math.min(w.t, MAX_PLAY_SECONDS); }
  const deadAt = w.deadAt;
  while (w.t < deadAt + POST_WHISTLE) { stepWorld(w); frames.push(snap(w, w.t - DT)); }
  const fatigueGain: Record<string, number> = {}, heat = w.tags.includes('hotWeather') ? 1.15 : 1;
  for (const a of w.actors) {
    const base = LINEMEN.has(a.pos) ? 0.035 : 0.03 + 0.004 * (sprint.get(a.id) ?? 0);
    fatigueGain[a.playerId] = heat * base * (1.4 - effective(a, 'stamina', { tags: w.tags }) / 100);
  }
  return { actors: w.actors, frames, events: w.events, checks: w.log.items, outcome: outcomeOf(w, input), deadAt, fatigueGain, flags: (w.shared.flags as Flag[] | undefined) ?? [] };
}
