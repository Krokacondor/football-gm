import { createRng } from '@fgm/core';
import type { SituationTag, Team } from '@fgm/people';
import { makeActor, type Actor } from '../actors.js';
import { endPlay, looseBallSystem, startLoose } from '../ball.js';
import { go } from '../brains/common.js';
import { carrier } from '../brains/carrier.js';
import { startReturn } from '../brains/returns.js';
import { CheckLog } from '../checks.js';
import { DT, HALF_WIDTH, MAX_PLAY_SECONDS } from '../constants.js';
import { attemptTackles, whistleSystem } from '../contact.js';
import { stepWorld, type World } from '../engine.js';
import { RULES } from '../game/rules.js';
import type { Frame, PlayResult } from '../play.js';
import { effective } from '../ratings.js';
import { coverage, kicker, ks, returnBlocker, returner, toBall, type KickState } from './brains.js';
import { kickCheck, type KickFlight } from './kick.js';
import type { SpecialPlay } from './library.js';
import { kickoffAlignment, type Spot } from './setup.js';
import { unitLineup, type UnitKind } from './units.js';

export interface SpecialInput { kicking: Team; receiving: Team; play: SpecialPlay; ret: SpecialPlay; losX: number; losY: number; seed: number; fatigue: ReadonlyMap<string, number>; tags?: SituationTag[] }
export interface KickInfo { kind: string; distance: number; hang: number; landedX: number; fairCatch: boolean; muffed: boolean; touchback: boolean; blocked: boolean; good?: boolean; recoveredBy: 'kicking' | 'receiving' }
export interface SpecialResult extends PlayResult { kick: KickInfo }

const PRE = 1.0, POST = 1.4;
const snap = (w: World, t: number): Frame => {
  const pos = new Float32Array(44); w.actors.forEach((a, k) => { pos[2 * k] = a.x; pos[2 * k + 1] = a.y; });
  return { t: Math.round(t * 1e6) / 1e6, pos, ball: [w.ball.x, w.ball.y, w.ball.z], holder: w.ball.holder ? w.actors.indexOf(w.ball.holder) : -1 };
};

function buildSpecialWorld(i: SpecialInput, kUnit: UnitKind, rUnit: UnitKind, spots: { kicking: Spot[]; receiving: Spot[] }): World {
  const kl = unitLineup(i.kicking, kUnit, i.fatigue), rl = unitLineup(i.receiving, rUnit, i.fatigue);
  const mk = (side: 'O' | 'D', s: Spot, p: ReturnType<typeof kl.get>) => { const a = makeActor(p!, side, s.slot, s.x, s.y + i.losY, i.fatigue.get(p!.id) ?? 0); a.mem.laneY = s.y; return a; };
  const actors: Actor[] = [...spots.kicking.map(s => mk('O', s, kl.get(s.slot))), ...spots.receiving.map(s => mk('D', s, rl.get(s.slot)))];
  const w: World = {
    t: 0, rng: createRng(i.seed), actors, byId: new Map(actors.map(a => [a.id, a])), brains: new Map(),
    ball: { mode: 'held', x: 0, y: i.losY, z: 0.3, holder: null }, log: undefined as unknown as CheckLog, events: [],
    losY: i.losY, tags: i.tags ?? [], blocks: [], hist: new Map(), carrier: null, scramble: false, dead: null, deadAt: 0, systems: [],
    shared: { goalX: 100 - i.losX, losX: i.losX, kickMode: true, turnoverKind: 'return' },
  };
  w.log = new CheckLog(() => w.t);
  w.carrierBrain = carrier;
  w.looseBrain = (self, ww) => go(self, ww, ww.ball.x, ww.ball.y, { arrive: false });
  return w;
}

/** Ball in the air on a kick, the catch (or muff, or bounce), and where it lands. */
function kickSystem(flight: KickFlight, aimY: number) {
  return (w: World): void => {
    const k = ks(w);
    if (!k.launched) {
      if (w.t < k.kickT) return;
      k.launched = true; w.ball.mode = 'kick';
      const L = { x: flight.distance, y: w.losY + aimY + flight.lateral }; k.land = L;
      const recv = w.actors.filter(a => a.side === 'D' && (a.slot === 'KR' || a.slot === 'KR2' || a.slot === 'PR')).sort((a, b) => Math.hypot(a.x - L.x, a.y - L.y) - Math.hypot(b.x - L.x, b.y - L.y));
      k.catcher = recv[0]?.id;
      w.shared.kickStart = { x: w.ball.x, y: w.ball.y, t: w.t };
      w.events.push({ t: w.t, kind: 'kick', actor: w.actors.find(a => a.slot === 'K' || a.slot === 'P')?.id });
      return;
    }
    if (k.landed || w.ball.mode !== 'kick') return;
    const s = w.shared.kickStart as { x: number; y: number; t: number }, u = Math.min(1, (w.t - s.t) / flight.hang), L = k.land!;
    w.ball.x = s.x + (L.x - s.x) * u; w.ball.y = s.y + (L.y - s.y) * u; w.ball.z = 0.5 + Math.sin(Math.PI * u) * flight.height;
    if (u < 1) return;
    k.landed = true;
    const goal = w.shared.goalX as number;
    if (Math.abs(L.y) > HALF_WIDTH) { w.shared.kickEnd = 'outOfBounds'; endPlay(w, 'kickOut'); return; }
    if (L.x >= goal + 10) { w.shared.kickEnd = 'touchback'; endPlay(w, 'touchback'); return; }
    const kick = k.kind;
    if (kick === 'kickoff' && L.x < goal - 20) { w.shared.kickEnd = 'short'; endPlay(w, 'short'); return; }
    const c = k.catcher ? w.byId.get(k.catcher)! : undefined;
    if (c && Math.hypot(c.x - L.x, c.y - L.y) < 1.6 && kick !== 'onside') {
      const ctx = { tags: w.tags }, p = Math.min(0.995, 0.97 * (0.9 + effective(c, 'catchSecurity', ctx) / 500)), ok = w.rng.chance(p);
      w.log.add({ kind: 'catch', actors: [c.id], inputs: { security: Math.round(effective(c, 'catchSecurity', ctx)) }, chance: p, ok, outcome: ok ? 'fields the kick' : 'muffs the kick' });
      if (!ok) { w.shared.muffed = true; startLoose(w, c, 'muff'); return; }
      // Deep in the end zone the returner downs it.
      if (L.x >= goal + 2) { w.shared.kickEnd = 'touchback'; w.ball.mode = 'held'; w.ball.holder = c; endPlay(w, 'touchback'); return; }
      w.events.push({ t: w.t, kind: 'catch', actor: c.id }); startReturn(w, c, 'fumble'); w.shared.turnoverKind = 'return'; return;
    }
    if (L.x >= goal) { w.shared.kickEnd = 'touchback'; endPlay(w, 'touchback'); return; }
    // Untouched in the field of play: a live ball that bounces.
    w.events.push({ t: w.t, kind: 'land' });
    const ghost = { ...w.actors[0], x: L.x, y: L.y, id: 'ball' } as Actor;
    startLoose(w, ghost, 'bounce');
  };
}

/** Kickoffs (this task); punts and field goals extend this in Tasks 6–7. */
export function simulateSpecial(i: SpecialInput): SpecialResult {
  const kind = i.play.kick?.kind ?? 'kickoff';
  const spots = kickoffAlignment(i.losX, i.play, i.ret);
  const w = buildSpecialWorld(i, 'kickoff', 'kickReturn', spots);
  const k: KickState = { kickT: 0.7, launched: false, landed: false, scheme: i.ret.scheme, kind };
  w.shared.kick = k;
  const kickerA = w.actors.find(a => a.slot === 'K')!, flight = kickCheck(w.rng, kickerA, i.play.kick!, { tags: w.tags });
  for (const a of w.actors) {
    // Onside: the kicking team takes a running start to the line, then attacks the ball once it is kicked.
    if (a.side === 'O') w.brains.set(a.id, a.slot === 'K' ? kicker : kind === 'onside' ? (self, ww) => { if (ks(ww).launched) toBall(self, ww); else go(self, ww, 0.6, self.y, { arrive: false }); } : coverage);
    else w.brains.set(a.id, a.slot === 'KR' || a.slot === 'KR2' ? returner : returnBlocker);
  }
  // Onside: the kicking team may recover only once the ball has gone 10 yards.
  w.shared.mayRecover = (a: Actor) => a.side === 'D' || w.ball.x >= 10;
  w.systems.push(kickSystem(flight, i.play.kick!.aimY), looseBallSystem, attemptTackles, whistleSystem);
  return run(w, i, kind, flight);
}

function run(w: World, i: SpecialInput, kind: string, flight: KickFlight): SpecialResult {
  const frames: Frame[] = [];
  for (let t = -PRE; t < 0; t += DT) frames.push(snap(w, t));
  while (!w.dead && w.t < MAX_PLAY_SECONDS) { stepWorld(w); frames.push(snap(w, w.t - DT)); }
  if (!w.dead) { w.dead = 'timeout'; w.deadAt = w.t; }
  const deadAt = w.deadAt;
  while (w.t < deadAt + POST) { stepWorld(w); frames.push(snap(w, w.t - DT)); }
  const fatigueGain: Record<string, number> = {}; for (const a of w.actors) fatigueGain[a.playerId] = 0.02;
  return { actors: w.actors, frames, events: w.events, checks: w.log.items, deadAt, fatigueGain, ...specialOutcome(w, i, kind, flight) };
}

function specialOutcome(w: World, i: SpecialInput, kind: string, flight: KickFlight): Pick<SpecialResult, 'outcome' | 'kick'> {
  const k = ks(w), end = w.shared.kickEnd as string | undefined, c = w.carrier ?? w.ball.holder;
  const kick: KickInfo = { kind, distance: flight.distance, hang: flight.hang, landedX: k.land?.x ?? 0, fairCatch: false, muffed: !!w.shared.muffed, touchback: false, blocked: false, recoveredBy: 'receiving' };
  const base = { end: 'tackle' as const, yards: 0, spotX: i.losX, possessionChange: true, stats: {} };
  if (end === 'touchback') { kick.touchback = true; return { kick, outcome: { ...base, returnSpot: RULES.kickoffTouchbackTo } }; }
  if (end === 'short' || end === 'outOfBounds') return { kick, outcome: { ...base, returnSpot: RULES.kickoffShortTo } };
  if (c && c.side === 'O') {   // the kicking team came up with it
    kick.recoveredBy = 'kicking';
    return { kick, outcome: { ...base, possessionChange: false, spotX: Math.max(1, Math.min(99, Math.round(i.losX + c.x))) } };
  }
  const raw = i.losX + (c?.x ?? w.ball.x);
  if (w.dead === 'touchdown') return { kick, outcome: { ...base, end: 'touchdown', scoredBy: 'defense', ballCarrier: c?.playerId } };
  return { kick, outcome: { ...base, end: w.dead === 'kickOut' ? 'outOfBounds' : 'tackle', ballCarrier: c?.playerId, tackler: c?.mem.tackler ? w.byId.get(c.mem.tackler as string)?.playerId : undefined,
    returnSpot: Math.max(1, Math.min(99, Math.round(100 - raw))) } };
}
