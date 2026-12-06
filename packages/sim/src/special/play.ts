import { createRng } from '@fgm/core';
import type { SituationTag, Team } from '@fgm/people';
import { makeActor, type Actor } from '../actors.js';
import { endPlay, looseBallSystem, startLoose } from '../ball.js';
import { go } from '../brains/common.js';
import { carrier } from '../brains/carrier.js';
import { startReturn } from '../brains/returns.js';
import { CheckLog } from '../checks.js';
import { clamp } from '../checks.js';
import { DT, HALF_WIDTH, MAX_PLAY_SECONDS } from '../constants.js';
import { attemptTackles, whistleSystem } from '../contact.js';
import { stepWorld, type World } from '../engine.js';
import type { Flag } from '../game/penalties.js';
import { RULES } from '../game/rules.js';
import type { Frame, PlayResult } from '../play.js';
import { effective, type Wind } from '../ratings.js';
import { assignProtection, coverage, fgKicker, fgLine, fgRusher, gunner, holder, jammer, kicker, ks, protector, puntRusher, punter, returnBlocker, returner, toBall, type KickState } from './brains.js';
import { fgGood, kickCheck, snapCheck, type KickFlight } from './kick.js';
import type { SpecialPlay } from './library.js';
import { fgAlignment, kickoffAlignment, puntAlignment, type Spot } from './setup.js';
import { unitLineup, type UnitKind } from './units.js';

export interface SpecialInput { kicking: Team; receiving: Team; play: SpecialPlay; ret: SpecialPlay; losX: number; losY: number; seed: number; fatigue: ReadonlyMap<string, number>; tags?: SituationTag[]; wind?: Wind;
  /** Players who can't play (injured). */
  unavailable?: ReadonlySet<string> }
export interface KickInfo { kind: string; distance: number; hang: number; landedX: number; fairCatch: boolean; muffed: boolean; touchback: boolean; blocked: boolean; good?: boolean; recoveredBy: 'kicking' | 'receiving' }
export interface SpecialResult extends PlayResult { kick: KickInfo }

const PRE = 1.0, POST = 1.4;
const snap = (w: World, t: number): Frame => {
  const pos = new Float32Array(44); w.actors.forEach((a, k) => { pos[2 * k] = a.x; pos[2 * k + 1] = a.y; });
  return { t: Math.round(t * 1e6) / 1e6, pos, ball: [w.ball.x, w.ball.y, w.ball.z], holder: w.ball.holder ? w.actors.indexOf(w.ball.holder) : -1 };
};

function buildSpecialWorld(i: SpecialInput, kUnit: UnitKind, rUnit: UnitKind, spots: { kicking: Spot[]; receiving: Spot[] }): World {
  const kl = unitLineup(i.kicking, kUnit, i.fatigue, i.unavailable), rl = unitLineup(i.receiving, rUnit, i.fatigue, i.unavailable);
  const mk = (side: 'O' | 'D', s: Spot, p: ReturnType<typeof kl.get>) => { const a = makeActor(p!, side, s.slot, s.x, s.y + i.losY, i.fatigue.get(p!.id) ?? 0, i.tags ?? []); a.mem.laneY = s.y; return a; };
  const actors: Actor[] = [...spots.kicking.map(s => mk('O', s, kl.get(s.slot))), ...spots.receiving.map(s => mk('D', s, rl.get(s.slot)))];
  const w: World = {
    t: 0, rng: createRng(i.seed), actors, byId: new Map(actors.map(a => [a.id, a])), brains: new Map(),
    ball: { mode: 'held', x: 0, y: i.losY, z: 0.3, holder: null }, log: undefined as unknown as CheckLog, events: [],
    losY: i.losY, tags: i.tags ?? [], blocks: [], hist: new Map(), carrier: null, scramble: false, dead: null, deadAt: 0, systems: [],
    shared: { goalX: 100 - i.losX, losX: i.losX, kickMode: true, turnoverKind: 'return', wind: i.wind },
  };
  w.log = new CheckLog(() => w.t);
  w.carrierBrain = carrier;
  w.looseBrain = (self, ww) => go(self, ww, ww.ball.x, ww.ball.y, { arrive: false });
  return w;
}

/** A held ball goes where its holder goes (returns, the punter's steps). */
const heldBall = (w: World): void => { const h = w.ball.holder; if (w.ball.mode === 'held' && h) { w.ball.x = h.x + 0.35; w.ball.y = h.y + 0.2; w.ball.z = 1; } };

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
      // Punts: a ball coming down inside the 10 is left to bounce.
      if (k.kind === 'punt' && L.x > (w.shared.goalX as number) - 10) { k.letBounce = true; k.catcher = undefined; }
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
      if (!ok) { w.shared.muffed = true; w.shared.touched = true; startLoose(w, c, 'muff'); return; }
      if (kick === 'punt') {
        // Cover arriving with the ball: a returner who reads it calls a fair catch.
        const near = Math.min(...w.actors.filter(a => a.side === 'O').map(a => Math.hypot(a.x - c.x, a.y - c.y)));
        if (near < 4) {
          const pf = clamp(0.55 + 0.004 * effective(c, 'returnVision', ctx), 0.3, 0.97), fc = w.rng.chance(pf);
          w.log.add({ kind: 'decision', actors: [c.id], inputs: { cover: Math.round(near * 10) / 10 }, chance: pf, ok: fc, outcome: fc ? 'fair catch' : 'tries to return it' });
          if (fc) { w.shared.kickEnd = 'fairCatch'; w.ball.mode = 'held'; w.ball.holder = c; w.events.push({ t: w.t, kind: 'fairCatch', actor: c.id }); endPlay(w, 'fairCatch'); return; }
        }
      }
      // Deep in the end zone the returner downs it.
      if (L.x >= goal + 2) { w.shared.kickEnd = 'touchback'; w.ball.mode = 'held'; w.ball.holder = c; endPlay(w, 'touchback'); return; }
      w.shared.caughtRaw = 100 + L.x - goal;   // in the kicking team's yard lines: the receivers' goal line is 100
      w.events.push({ t: w.t, kind: 'catch', actor: c.id }); startReturn(w, c, 'fumble'); w.shared.turnoverKind = 'return'; return;
    }
    if (L.x >= goal) { w.shared.kickEnd = 'touchback'; endPlay(w, 'touchback'); return; }
    // Untouched in the field of play: a live ball that bounces.
    w.events.push({ t: w.t, kind: 'land' });
    const ghost = { ...w.actors[0], x: L.x, y: L.y, id: 'ball' } as Actor;
    startLoose(w, ghost, 'bounce');
    // A punt mostly rolls on.
    if (kick === 'punt') { const lo = w.shared.loose as { x1: number; y1: number }; lo.x1 = L.x + w.rng.normal(5, 4); lo.y1 = L.y + w.rng.normal(0, 3); }
  };
}

/** Punts before the kick: the long snap, the punter's catch and steps, the block check at the kick; then a dead-ball watch on loose punts. */
function puntSystem(snapRes: { ok: boolean; delay: number; loose: boolean }, release: number) {
  return (w: World): void => {
    const k = ks(w), P = w.actors.find(a => a.side === 'O' && a.slot === 'P')!, goal = w.shared.goalX as number, backLine = goal - 110;
    if (!k.launched && w.ball.mode === 'snap') {
      const u = Math.min(1, w.t / snapRes.delay), sx = -0.3, sy = w.losY;
      w.ball.x = sx + (P.x - sx) * u; w.ball.y = sy + (P.y - sy) * u; w.ball.z = 0.5 + 0.6 * u;
      if (snapRes.loose && u >= 0.8) {
        // Over his head or off his hands: a live ball behind the shield.
        w.events.push({ t: w.t, kind: 'badSnap' });
        const ghost = { ...P, x: P.x - 1, y: P.y, id: 'ball' } as Actor; startLoose(w, ghost, 'fumble');
        const lo = w.shared.loose as { x1: number; y1: number }; lo.x1 = P.x - 2 - w.rng.next() * 7; lo.y1 = P.y + w.rng.normal(0, 4);
        return;
      }
      if (u >= 1) { w.ball.mode = 'held'; w.ball.holder = P; if (!snapRes.ok) w.carrier = P; P.mem.since = w.t; w.events.push({ t: w.t, kind: snapRes.ok ? 'snap' : 'badSnap', actor: P.id }); k.kickT = Infinity; w.shared.puntAt = w.t + release; }
      return;
    }
    if (!k.launched && w.ball.holder === P && P.mem.wrap === undefined && w.t >= (w.shared.puntAt as number)) {
      // A rusher at the punt point gets a hand on it.
      w.ball.x = P.x + 0.5; w.ball.y = P.y;
      const ctx = { tags: w.tags }, kx = P.x + 1.2;
      const r = w.actors.filter(a => a.side === 'D' && Math.hypot(a.x - kx, a.y - P.y) < 2.1).sort((a, b) => Math.hypot(a.x - kx, a.y - P.y) - Math.hypot(b.x - kx, b.y - P.y))[0];
      w.carrier = null;
      if (r) {
        const d = Math.hypot(r.x - kx, r.y - P.y), pb = clamp(0.5 - 0.22 * d + 0.004 * (effective(r, 'speed', ctx) - 70), 0.03, 0.75), blocked = w.rng.chance(pb);
        w.log.add({ kind: 'block', actors: [r.id, P.id], inputs: { distance: Math.round(d * 10) / 10 }, chance: pb, ok: blocked, outcome: blocked ? 'punt blocked' : 'gets a piece of nothing' });
        if (blocked) {
          w.shared.blocked = true; w.events.push({ t: w.t, kind: 'blocked', actor: r.id });
          const ghost = { ...P, x: kx, y: P.y, id: 'ball' } as Actor; startLoose(w, ghost, 'bounce');
          const lo = w.shared.loose as { x1: number; y1: number }; lo.x1 = kx + w.rng.normal(-5, 4); lo.y1 = P.y + w.rng.normal(0, 4);
          return;
        }
      }
      k.kickT = w.t;
      return;
    }
    if (w.ball.mode !== 'loose' || w.dead) return;
    const b = w.ball;
    if (b.x < backLine) { w.shared.kickEnd = 'safety'; endPlay(w, 'outOfBounds'); return; }
    if (b.x > goal + 10) { w.shared.kickEnd = 'touchback'; endPlay(w, 'touchback'); return; }
    if (Math.abs(b.y) > HALF_WIDTH) { w.shared.kickEnd = 'outOfBounds'; endPlay(w, 'kickOut'); return; }
    if (k.launched && !w.shared.touched) {
      const lo = w.shared.loose as { t0: number };
      if (b.x >= goal) { w.shared.kickEnd = 'touchback'; endPlay(w, 'touchback'); return; }
      if (w.t - lo.t0 > 3) { w.shared.kickEnd = 'downed'; endPlay(w, 'downed'); }
    }
  };
}

/** One special-teams down: kickoffs, punts, field goals and extra points (an extra point is a field goal from the 15). */
export function simulateSpecial(i: SpecialInput): SpecialResult {
  if (i.play.unit === 'punt') return simulatePunt(i);
  if (i.play.unit === 'fieldGoal') return simulateFieldGoal(i);
  const kind = i.play.kick?.kind ?? 'kickoff';
  const spots = kickoffAlignment(i.losX, i.play, i.ret);
  const w = buildSpecialWorld(i, 'kickoff', 'kickReturn', spots);
  const k: KickState = { kickT: 0.7, launched: false, landed: false, scheme: i.ret.scheme, kind };
  w.shared.kick = k;
  const kickerA = w.actors.find(a => a.slot === 'K')!, flight = kickCheck(w.rng, kickerA, i.play.kick!, { tags: w.tags, wind: i.wind });
  for (const a of w.actors) {
    // Onside: the kicking team keeps both feet down at its line until the ball is kicked (NFL 6-6), then attacks the ball.
    if (a.side === 'O') w.brains.set(a.id, a.slot === 'K' ? kicker : kind === 'onside' ? (self, ww) => { if (ks(ww).launched) toBall(self, ww); } : coverage);
    else w.brains.set(a.id, a.slot === 'KR' || a.slot === 'KR2' ? returner : returnBlocker);
  }
  // Onside: the kicking team may recover only once the ball has gone 10 yards.
  w.shared.mayRecover = (a: Actor) => a.side === 'D' || w.ball.x >= 10;
  w.systems.push(kickSystem(flight, i.play.kick!.aimY), looseBallSystem, attemptTackles, whistleSystem, heldBall);
  return run(w, i, kind, flight);
}

function simulatePunt(i: SpecialInput): SpecialResult {
  const spots = puntAlignment(i.losX, i.ret);
  const w = buildSpecialWorld(i, 'punt', 'puntReturn', spots);
  const k: KickState = { kickT: Infinity, launched: false, landed: false, scheme: i.ret.scheme, kind: 'punt', cover: 'kick' };
  w.shared.kick = k;
  const P = w.actors.find(a => a.side === 'O' && a.slot === 'P')!, LS = w.actors.find(a => a.side === 'O' && a.slot === 'LS')!;
  const ctx = { tags: w.tags, wind: i.wind }, snapRes = snapCheck(w.rng, LS, -P.x, ctx), flight = kickCheck(w.rng, P, i.play.kick!, ctx);
  w.ball = { mode: 'snap', x: -0.3, y: i.losY, z: 0.5, holder: null };
  const block = i.ret.scheme === 'block';
  for (const a of w.actors) {
    if (a.side === 'O') { w.brains.set(a.id, a.slot === 'P' ? punter : a.slot.startsWith('G') ? gunner : protector); continue; }
    if (a.slot === 'PR') { w.brains.set(a.id, returner); continue; }
    const inside = a.slot === 'J2' || a.slot === 'J3';
    if (a.slot.startsWith('J') && !(block && inside)) { a.mem.jam = a.slot === 'J1' || a.slot === 'J2' ? 'O:G1' : 'O:G2'; w.brains.set(a.id, jammer); continue; }
    // Rushers: everyone up front on a block; two inside men jolt on a return; nobody on a safe.
    a.mem.rush = block || (i.ret.scheme !== 'safe' && (a.slot === 'R3' || a.slot === 'R4'));
    w.brains.set(a.id, puntRusher);
  }
  assignProtection(w);
  // After a bad (late) snap the punter is the carrier while he holds the ball (a rusher can tackle him) but runs his own brain.
  w.carrierBrain = (self, ww) => (self === P && !ks(ww).launched ? punter(self, ww) : carrier(self, ww));
  // Before the kick either team may recover; after it the receiving team may only once it has touched the ball.
  w.shared.mayRecover = (a: Actor) => !k.launched || a.side === 'O' || !!w.shared.touched;
  const lb = w.looseBrain!;
  w.looseBrain = (self, ww) => { if ((ww.shared.mayRecover as (a: Actor) => boolean)(self)) { lb(self, ww); return; } const dx = self.x - ww.ball.x, dy = self.y - ww.ball.y, d = Math.hypot(dx, dy) || 1; go(self, ww, ww.ball.x + dx / d * 6, ww.ball.y + dy / d * 6, { k: 0.6 }); };
  w.systems.push(puntSystem(snapRes, 1.25), kickSystem(flight, i.play.kick!.aimY), looseBallSystem, attemptTackles, whistleSystem, heldBall);
  return run(w, i, 'punt', flight);
}

/** Chance a rusher right in the kick lane gets a hand on it (plan E task 9: was 0.25; in games 4.2% of kicks were blocked, NFL ≈ 1.5–2%). */
export const FG_BLOCK_BASE = 0.12;
/** Field goal: the snap to the holder, the hold and kick (≈1.3 s), a block check for a rusher in the kick lane, then the flight to the posts. */
function fgSystem(snapRes: { ok: boolean; delay: number; loose: boolean }, flight: KickFlight, yards: number) {
  return (w: World): void => {
    const k = ks(w), H = w.actors.find(a => a.side === 'O' && a.slot === 'H')!, K = w.shared.kickPoint as { x: number; y: number };
    if (!k.launched && w.ball.mode === 'snap') {
      const u = Math.min(1, w.t / snapRes.delay), sx = -0.3, sy = w.losY;
      w.ball.x = sx + (H.x - sx) * u; w.ball.y = sy + (H.y - sy) * u; w.ball.z = 0.5 + 0.1 * u;
      if (snapRes.loose && u >= 0.9) {
        w.events.push({ t: w.t, kind: 'badSnap' });
        const ghost = { ...H, x: H.x, y: H.y, id: 'ball' } as Actor; startLoose(w, ghost, 'fumble');
        return;
      }
      if (u >= 1) { w.ball.mode = 'held'; w.ball.holder = H; w.events.push({ t: w.t, kind: snapRes.ok ? 'snap' : 'badSnap', actor: H.id }); k.kickT = w.t + 0.95; }
      return;
    }
    if (!k.launched && w.ball.holder === H && w.t >= k.kickT) {
      k.launched = true; w.ball.mode = 'kick'; w.ball.holder = null; w.ball.x = K.x; w.ball.y = K.y;
      w.shared.kickStart = { x: K.x, y: K.y, t: w.t };
      w.events.push({ t: w.t, kind: 'kick', actor: w.actors.find(a => a.side === 'O' && a.slot === 'K')?.id });
      // A rusher within a yard of the low part of the kick's path gets a hand on it.
      const ctx = { tags: w.tags }, lane = (a: Actor) => Math.hypot(a.x - Math.min(K.x + 4, Math.max(K.x, a.x)), a.y - K.y);
      const r = w.actors.filter(a => a.side === 'D' && lane(a) < 1).sort((a, b) => lane(a) - lane(b))[0];
      if (r) {
        const d = lane(r), pb = clamp(FG_BLOCK_BASE - 0.22 * d + 0.004 * (effective(r, 'speed', ctx) - 70), 0.03, 0.5), blocked = w.rng.chance(pb);
        w.log.add({ kind: 'block', actors: [r.id], inputs: { distance: Math.round(d * 10) / 10 }, chance: pb, ok: blocked, outcome: blocked ? 'kick blocked' : 'kick gets over him' });
        if (blocked) {
          w.shared.blocked = true; w.events.push({ t: w.t, kind: 'blocked', actor: r.id });
          const ghost = { ...r, x: K.x + 1.5, y: K.y, id: 'ball' } as Actor; startLoose(w, ghost, 'bounce');
          const lo = w.shared.loose as { x1: number; y1: number }; lo.x1 = K.x + w.rng.normal(-2, 5); lo.y1 = K.y + w.rng.normal(0, 5);
        }
      }
      return;
    }
    if (k.launched && w.ball.mode === 'kick') {
      const st = w.shared.kickStart as { x: number; y: number; t: number }, u = Math.min(1, (w.t - st.t) / flight.hang), goal = w.shared.goalX as number;
      const toX = goal + 10, toY = w.losY + flight.lateral * Math.min(1, (toX - st.x) / Math.max(1, yards));
      w.ball.x = st.x + (toX - st.x) * u; w.ball.y = st.y + (toY - st.y) * u; w.ball.z = 0.5 + Math.sin(Math.PI * u * 0.6) * flight.height;
      if (u >= 1) { k.landed = true; w.shared.kickEnd = fgGood(flight, yards) ? 'good' : 'miss'; endPlay(w, 'fieldGoal'); }
    }
  };
}

function simulateFieldGoal(i: SpecialInput): SpecialResult {
  const w = buildSpecialWorld(i, 'fieldGoal', 'fgBlock', fgAlignment(i.ret));
  const yards = 100 - i.losX + RULES.fgHoldDepth + 10, spec = { ...i.play.kick!, aimX: yards };
  const k: KickState = { kickT: Infinity, launched: false, landed: false, scheme: i.ret.scheme, kind: 'fieldGoal', cover: 'land' };
  w.shared.kick = k; w.shared.kickPoint = { x: -RULES.fgHoldDepth, y: i.losY };
  const Kk = w.actors.find(a => a.side === 'O' && a.slot === 'K')!, LS = w.actors.find(a => a.side === 'O' && a.slot === 'LS')!;
  const ctx = { tags: w.tags, wind: i.wind }, snapRes = snapCheck(w.rng, LS, RULES.fgHoldDepth, ctx), flight = kickCheck(w.rng, Kk, spec, ctx);
  w.ball = { mode: 'snap', x: -0.3, y: i.losY, z: 0.5, holder: null };
  for (const a of w.actors) {
    if (a.side === 'O') { w.brains.set(a.id, a.slot === 'H' ? holder : a.slot === 'K' ? fgKicker : fgLine); continue; }
    a.mem.rush = a.slot !== 'B10' && a.slot !== 'B11';
    w.brains.set(a.id, fgRusher);
  }
  assignProtection(w);
  w.shared.mayRecover = () => true;
  w.systems.push(fgSystem(snapRes, flight, yards), looseBallSystem, attemptTackles, whistleSystem, heldBall);
  return run(w, i, 'fieldGoal', flight, yards);
}

function run(w: World, i: SpecialInput, kind: string, flight: KickFlight, yards?: number): SpecialResult {
  const frames: Frame[] = [];
  for (let t = -PRE; t < 0; t += DT) frames.push(snap(w, t));
  while (!w.dead && w.t < MAX_PLAY_SECONDS) { stepWorld(w); frames.push(snap(w, w.t - DT)); }
  if (!w.dead) { w.dead = 'timeout'; w.deadAt = w.t; }
  const deadAt = w.deadAt;
  while (w.t < deadAt + POST) { stepWorld(w); frames.push(snap(w, w.t - DT)); }
  const fatigueGain: Record<string, number> = {}; for (const a of w.actors) fatigueGain[a.playerId] = 0.02;
  return { actors: w.actors, frames, events: w.events, checks: w.log.items, deadAt, fatigueGain, flags: (w.shared.flags as Flag[] | undefined) ?? [], ...specialOutcome(w, i, kind, flight, yards) };
}

/**
 * A returner downed at `raw` (kicking team's yard lines; the receivers' goal line is 100): in the field of play, null; in his own end
 * zone, a touchback when he caught it there (or recovered a muff) and a safety when he carried it back in from the field.
 */
export function endZoneDown(raw: number, caughtRaw: number | undefined): 'touchback' | 'safety' | null {
  if (raw < 100) return null;
  return caughtRaw !== undefined && caughtRaw < 100 ? 'safety' : 'touchback';
}
const inEndZone = (w: World, raw: number, kick: KickInfo, base: { end: 'tackle'; yards: number; spotX: number; possessionChange: boolean; stats: {} }, touchbackTo: number, c: Actor | null): Pick<SpecialResult, 'outcome' | 'kick'> | null => {
  const ez = endZoneDown(raw, w.shared.caughtRaw as number | undefined);
  if (ez === 'touchback') { kick.touchback = true; return { kick, outcome: { ...base, returnSpot: touchbackTo } }; }
  if (ez === 'safety') return { kick, outcome: { ...base, possessionChange: false, safety: true, scoredBy: 'offense', ballCarrier: c?.playerId } };
  return null;
};

function specialOutcome(w: World, i: SpecialInput, kind: string, flight: KickFlight, yards?: number): Pick<SpecialResult, 'outcome' | 'kick'> {
  const k = ks(w), end = w.shared.kickEnd as string | undefined, c = w.carrier ?? w.ball.holder;
  const kick: KickInfo = { kind, distance: flight.distance, hang: flight.hang, landedX: k.land?.x ?? 0, fairCatch: false, muffed: !!w.shared.muffed, touchback: false, blocked: !!w.shared.blocked, recoveredBy: 'receiving' };
  const base = { end: 'tackle' as const, yards: 0, spotX: i.losX, possessionChange: true, stats: {} };
  if (kind === 'punt') return puntOutcome(w, i, kick, base, end, c);
  if (kind === 'fieldGoal') return fgOutcome(w, i, kick, base, end, c, yards!);
  if (end === 'touchback') { kick.touchback = true; return { kick, outcome: { ...base, returnSpot: RULES.kickoffTouchbackTo } }; }
  if (end === 'short' || end === 'outOfBounds') return { kick, outcome: { ...base, returnSpot: RULES.kickoffShortTo } };
  if (c && c.side === 'O') {   // the kicking team came up with it
    kick.recoveredBy = 'kicking';
    return { kick, outcome: { ...base, possessionChange: false, spotX: Math.max(1, Math.min(99, Math.round(i.losX + c.x))) } };
  }
  const raw = i.losX + (c?.x ?? w.ball.x);
  if (w.dead === 'touchdown') return { kick, outcome: { ...base, end: 'touchdown', scoredBy: 'defense', ballCarrier: c?.playerId } };
  const ez = inEndZone(w, raw, kick, base, RULES.kickoffTouchbackTo, c);
  if (ez) return ez;
  return { kick, outcome: { ...base, end: w.dead === 'kickOut' ? 'outOfBounds' : 'tackle', ballCarrier: c?.playerId, tackler: c?.mem.tackler ? w.byId.get(c.mem.tackler as string)?.playerId : undefined,
    returnSpot: Math.max(1, Math.min(99, Math.round(100 - raw))) } };
}

/** Punt results, in the kicking team's yard lines (raw = losX + local x). */
function puntOutcome(w: World, i: SpecialInput, kick: KickInfo, base: { end: 'tackle'; yards: number; spotX: number; possessionChange: boolean; stats: {} }, end: string | undefined, c: Actor | null): Pick<SpecialResult, 'outcome' | 'kick'> {
  const raw = (x: number) => i.losX + x, recvSpot = (x: number) => Math.max(1, Math.min(99, Math.round(100 - raw(x))));
  const k = ks(w);
  if (end === 'safety') return { kick, outcome: { ...base, possessionChange: false, safety: true } };
  if (end === 'touchback') { kick.touchback = true; return { kick, outcome: { ...base, returnSpot: RULES.puntTouchbackTo } }; }
  if (end === 'fairCatch') { kick.fairCatch = true; return { kick, outcome: { ...base, returnSpot: recvSpot(c!.x) } }; }
  if (end === 'downed' || end === 'outOfBounds') return { kick, outcome: { ...base, end: end === 'outOfBounds' ? 'outOfBounds' : 'tackle', returnSpot: recvSpot(w.ball.x) } };
  if (c && c.side === 'O') {
    const spot = raw(c.x);
    if (spot <= 0) return { kick, outcome: { ...base, possessionChange: false, safety: true, ballCarrier: c.playerId } };
    // Downed by the kicking team before the receivers touched it: their ball where it was downed.
    if (k.launched && !w.shared.touched) return { kick, outcome: { ...base, returnSpot: recvSpot(c.x) } };
    kick.recoveredBy = 'kicking';
    return { kick, outcome: { ...base, possessionChange: false, ballCarrier: c.playerId, spotX: Math.min(99, Math.round(spot)) } };
  }
  if (w.dead === 'touchdown') return { kick, outcome: { ...base, end: 'touchdown', scoredBy: 'defense', ballCarrier: c?.playerId } };
  const ez = inEndZone(w, raw(c?.x ?? w.ball.x), kick, base, RULES.puntTouchbackTo, c);
  if (ez) return ez;
  return { kick, outcome: { ...base, end: w.dead === 'kickOut' ? 'outOfBounds' : 'tackle', ballCarrier: c?.playerId, tackler: c?.mem.tackler ? w.byId.get(c.mem.tackler as string)?.playerId : undefined, returnSpot: recvSpot(c?.x ?? w.ball.x) } };
}

/** Field goals: good, missed (defense's ball at the spot of the kick or the 20, whichever is further from its goal), or blocked/fumbled (played out). */
function fgOutcome(w: World, i: SpecialInput, kick: KickInfo, base: { end: 'tackle'; yards: number; spotX: number; possessionChange: boolean; stats: {} }, end: string | undefined, c: Actor | null, yards: number): Pick<SpecialResult, 'outcome' | 'kick'> {
  kick.distance = yards; kick.landedX = 0;
  if (end === 'good') { kick.good = true; return { kick, outcome: { ...base, possessionChange: false } }; }
  kick.good = false;
  if (end === 'miss') return { kick, outcome: { ...base, returnSpot: Math.max(20, 100 - (i.losX - RULES.fgHoldDepth)) } };
  if (w.dead === 'touchdown') return { kick, outcome: { ...base, end: 'touchdown', scoredBy: 'defense', ballCarrier: c?.playerId } };
  if (c && c.side === 'O') {
    const spot = i.losX + c.x;
    if (spot <= 0) return { kick, outcome: { ...base, possessionChange: false, safety: true, ballCarrier: c.playerId } };
    kick.recoveredBy = 'kicking';
    return { kick, outcome: { ...base, possessionChange: false, ballCarrier: c.playerId, spotX: Math.min(99, Math.round(spot)), yards: Math.round(c.x) } };
  }
  return { kick, outcome: { ...base, ballCarrier: c?.playerId, tackler: c?.mem.tackler ? w.byId.get(c.mem.tackler as string)?.playerId : undefined, returnSpot: Math.max(1, Math.min(99, Math.round(100 - (i.losX + (c?.x ?? w.ball.x))))) } };
}
