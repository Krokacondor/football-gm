import { decodeFrame, framePositions, type ActorMeta, type GameRecord, type GapKind, type PlayRecord, type Recording } from '@fgm/sim';

export type Phase = 'play' | 'between' | 'end';
const WALK = 4; // yd/s between plays in format 1 recordings
/** Sprint speeds to the line: the hurry-up jogs, the race to spike runs. */
const RACE: Partial<Record<GapKind, number>> = { hurry: 6, spike: 8 };
/** Gaps shown as a short card over a cut to the next formation. */
const CARDS: ReadonlySet<GapKind> = new Set<GapKind>(['change', 'score', 'quarter', 'half', 'timeout', 'twoMinute', 'injury']);
/** How long before the snap a huddle cuts to the next formation (the rest of the gap holds the end of the play). */
const SET_BEFORE_SNAP = 0.5;

export function locate(rec: Recording, t: number): { playIndex: number; local: number; phase: Phase } {
  const plays = rec.plays;
  for (let i = 0; i < plays.length; i++) {
    const p = plays[i], end = p.startT + p.duration;
    if (t < p.startT) return i === 0 ? { playIndex: 0, local: p.t0, phase: 'play' } : { playIndex: i - 1, local: t - (plays[i - 1].startT + plays[i - 1].duration), phase: 'between' };
    if (t <= end) return { playIndex: i, local: p.t0 + (t - p.startT), phase: 'play' };
  }
  const last = plays.length - 1;
  return { playIndex: last, local: t - (plays[last].startT + plays[last].duration), phase: 'end' };
}
export const totalDuration = (rec: Recording) => { const l = rec.plays.at(-1); return l ? l.startT + l.duration : 0; };

const realBefore = (rec: Recording, i: number): PlayRecord | undefined => { for (let k = i; k >= 0; k--) if (rec.plays[k].frames.length) return rec.plays[k]; return undefined; };
const realAfter = (rec: Recording, i: number): PlayRecord | undefined => { for (let k = i; k < rec.plays.length; k++) if (rec.plays[k].frames.length) return rec.plays[k]; return undefined; };
/** The gap after record i in broadcast seconds (the time to the next record's start). */
const gapLength = (rec: Recording, i: number) => { const p = rec.plays[i], n = rec.plays[i + 1]; return n ? n.startT - (p.startT + p.duration) : p.gap?.seconds ?? 0; };

export interface View {
  pos: Float32Array; ball: [number, number, number]; holder: number; play: PlayRecord; actors: ActorMeta[]; phase: Phase; local: number;
  /** Yellow flags on the field: where each foul was called. */
  flags: [number, number][];
  /** The ball's recent flight while a kick or throw is in the air: [x, y, height]. */
  trail: [number, number, number][];
}

type Picture = { pos: Float32Array; ball: [number, number, number]; holder: number; actors: ActorMeta[] };
const picture = (p: PlayRecord, frame: number[]): Picture => { const f = decodeFrame(frame); return { pos: f.pos, ball: f.ball, holder: f.holder, actors: p.actors }; };

/** Everyone on `to`'s actors, moved from where they were in `from` toward `to` at `speed` yd/s for `elapsed` seconds. */
function travel(from: Picture, to: Picture, speed: number, elapsed: number): Float32Array {
  const src = new Map(from.actors.map((a, i) => [a.playerId, i])), pos = new Float32Array(44);
  to.actors.forEach((a, k) => {
    const tx = to.pos[2 * k], ty = to.pos[2 * k + 1], s = src.get(a.playerId);
    const sx = s === undefined ? tx : from.pos[2 * s], sy = s === undefined ? ty : from.pos[2 * s + 1];
    const d = Math.hypot(tx - sx, ty - sy), u = d < 1e-9 ? 1 : Math.min(1, (speed * elapsed) / d);
    pos[2 * k] = sx + (tx - sx) * u; pos[2 * k + 1] = sy + (ty - sy) * u;
  });
  return pos;
}

/** Which way a record's offense attacks: +1 toward x = 100. Format 1 had home always attacking +x. */
export const attackDir = (p: Pick<PlayRecord, 'offense' | 'attack'>): 1 | -1 => p.attack ?? (p.offense === 'home' ? 1 : -1);

/** The victory formation at the record's line of scrimmage, built from the last real play's people. */
function victory(p: PlayRecord, from: Picture, kneeling: boolean): Picture {
  const dir = attackDir(p), x0 = p.losX, y0 = Math.max(-3.08, Math.min(3.08, from.ball[1]));
  const off = from.actors.map((a, i) => [a, i] as const).filter(([a]) => a.side === p.offense);
  const def = from.actors.map((a, i) => [a, i] as const).filter(([a]) => a.side !== p.offense);
  // Offense: centre and four linemen, QB under centre, two wings, two up-backs, one deep. Defense: seven at the line, four back.
  const LINE: [number, number][] = [[-0.4, 0], [-0.4, -1.3], [-0.4, 1.3], [-0.4, -2.6], [-0.4, 2.6]], QB: [number, number] = [-1.3, 0];
  const REST: [number, number][] = [[-0.8, -4], [-0.8, 4], [-3, -1.5], [-3, 1.5], [-8, 0], [-0.8, -5.3], [-0.8, 5.3]];
  const D: [number, number][] = [[1, -3.9], [1, -2.6], [1, -1.3], [1, 0], [1, 1.3], [1, 2.6], [1, 3.9], [5, -6], [5, 6], [8, -3], [8, 3]];
  const lineRank = (a: ActorMeta) => ['C', 'OG', 'OT'].indexOf(a.pos as string);
  const linemen = off.filter(([a]) => lineRank(a) >= 0).sort((x, y) => lineRank(x[0]) - lineRank(y[0])).slice(0, LINE.length);
  const qbEntry = off.find(([a]) => a.pos === 'QB'), others = off.filter(e => !linemen.includes(e) && e !== qbEntry);
  const pos = new Float32Array(from.pos), put = (i: number, [dx, dy]: [number, number]) => { pos[2 * i] = x0 + dir * dx; pos[2 * i + 1] = y0 + dy; };
  linemen.forEach(([, i], k) => put(i, LINE[k]));
  if (qbEntry) put(qbEntry[1], QB);
  others.forEach(([, i], k) => put(i, REST[Math.min(k, REST.length - 1)]));
  def.forEach(([, i], k) => put(i, D[Math.min(k, D.length - 1)]));
  const qb = qbEntry ? qbEntry[1] : -1;
  const ball: [number, number, number] = kneeling && qb >= 0 ? [pos[2 * qb], pos[2 * qb + 1], 0.5] : [x0, y0, 0.15];
  return { pos, ball, holder: kneeling ? qb : -1, actors: from.actors };
}

/** A quick line-up at the ball when no scrimmage formation follows (a kicking unit comes on after the spike): everyone runs straight to the line. */
function lineUp(p: PlayRecord, from: Picture): Picture {
  const dir = attackDir(p), x0 = p.losX, y0 = Math.max(-3.08, Math.min(3.08, from.ball[1])), pos = new Float32Array(from.pos);
  from.actors.forEach((a, i) => {
    const o = a.side === p.offense;
    pos[2 * i] = x0 + dir * (o ? (a.pos === 'QB' ? -1.3 : -1) : 1);
    if (o && (a.pos === 'QB' || a.pos === 'C')) pos[2 * i + 1] = y0;
  });
  return { pos, ball: [x0, y0, 0.15], holder: -1, actors: from.actors };
}

/** A spike: the QB takes the snap (0.3 s) and throws the ball into the ground in front of him. */
function spikeBall(pic: Picture, local: number): { ball: [number, number, number]; holder: number } {
  const qb = pic.actors.findIndex(a => a.pos === 'QB'), [bx, by] = pic.ball;
  if (qb < 0) return { ball: pic.ball, holder: -1 };
  const qx = pic.pos[2 * qb], qy = pic.pos[2 * qb + 1];
  if (local < 0.3) { const u = local / 0.3; return { ball: [bx + (qx - bx) * u, by + (qy - by) * u, 0.15 + 1.2 * u], holder: -1 }; }
  const u = Math.min(1, (local - 0.3) / 0.25), dx = Math.sign(bx - qx) || 1;
  return { ball: [qx + dx * 1.2 * u, qy, 1.35 * (1 - u)], holder: -1 };
}

function flagsOf(p: PlayRecord, upTo: number): [number, number][] {
  if (!p.frames.length) return p.flags?.length ? [[p.losX, 0]] : [];
  const out: [number, number][] = [];
  for (const e of p.events) if (e.kind === 'flag' && e.t <= upTo && e.actor !== undefined) { const f = framePositions(p, e.t); out.push([f.pos[2 * e.actor], f.pos[2 * e.actor + 1]]); }
  return out;
}

function trailOf(p: PlayRecord, local: number): [number, number, number][] {
  if (!p.frames.length || framePositions(p, local).ball[2] < 1.2) return [];
  const out: [number, number, number][] = [];
  for (let s = Math.max(p.t0, local - 3); s <= local + 1e-9; s += 0.1) { const b = framePositions(p, s).ball; if (b[2] >= 1 || out.length) out.push([b[0], b[1], b[2]]); }
  return out;
}

export function positionsAt(rec: Recording, t: number): View {
  const loc = locate(rec, t), i = loc.playIndex, p = rec.plays[i];
  const base = (pic: Picture, play = p): View => ({ ...pic, play, phase: loc.phase, local: loc.local, flags: [], trail: [] });
  if (loc.phase === 'play' && p.frames.length) {
    const f = framePositions(p, loc.local);
    return { ...f, play: p, actors: p.actors, phase: 'play', local: loc.local, flags: flagsOf(p, loc.local), trail: trailOf(p, loc.local) };
  }
  const fromRec = realBefore(rec, i), toRec = loc.phase === 'end' ? undefined : realAfter(rec, i + 1);
  if (!fromRec) { const n = toRec ?? p; return base(picture(n, n.frames[0] ?? []), n); }
  const last = picture(fromRec, fromRec.frames.at(-1)!), held: View = { ...base(last), flags: flagsOf(fromRec, Infinity) };

  // A kneel or spike down: no simulated play, drawn from the formation it was run from.
  if (loc.phase === 'play' && p.kind === 'play') {
    if (p.offenseCall.id === 'kneel') return base(victory(p, last, true));
    if (p.offenseCall.id === 'spike') { const set = toRec?.kind === 'play' ? picture(toRec, toRec.frames[0]) : lineUp(p, last); return base({ ...set, ...spikeBall(set, loc.local) }); }
    return held;
  }
  if (!toRec && loc.phase !== 'between') return held;
  const kind = p.gap?.kind, next = rec.plays[i + 1];
  // A gap before a kneel is a cut to the victory formation.
  if (kind === 'kneel' || (next && next.kind === 'play' && next.offenseCall.id === 'kneel' && !next.frames.length)) return base(victory(next ?? p, last, false));
  // The race to spike when no scrimmage formation follows (a kicking unit, or the spike is the last snap): everyone runs straight to the line.
  if (kind === 'spike' && next && (!toRec || toRec.kind !== 'play')) { const set2 = lineUp(next, last); return base({ ...set2, pos: travel(last, set2, RACE.spike!, loc.local) }); }
  if (!toRec) return held;
  const set = picture(toRec, toRec.frames[0]);
  if (kind === undefined) return base({ ...set, pos: travel(last, set, WALK, loc.local), holder: -1 });   // format 1: walk to the line
  const race = RACE[kind];
  if (race) return base({ ...set, pos: travel(last, set, race, loc.local), holder: -1 });
  // A flag or card right after a race (a false start in the hurry-up): the players stay set where they raced to.
  const raced = fromRec.gap?.kind === 'hurry' || fromRec.gap?.kind === 'spike';
  if (raced && p.kind === 'marker') return { ...base(set), flags: flagsOf(p, Infinity) };
  const gap = gapLength(rec, i);
  if (CARDS.has(kind)) return loc.local < Math.min(0.6, gap / 2) ? held : base(set);
  // Huddle: hold the end of the play, then cut to the next formation already set — unless a card comes first.
  if (next && !next.frames.length && next.kind === 'marker') return held;
  return loc.local < (gap >= 1 ? gap - SET_BEFORE_SNAP : gap / 2) ? held : base(set);
}

export interface Scoreboard {
  home: number; away: number; down: number; distance: number; losX: number; firstDownX: number; offense: 'home' | 'away'; attack: 1 | -1; lastSummary: string;
  /** Format 2 only: the quarter, the game clock in seconds, and timeouts left. */
  quarter?: number; clock?: number; timeouts?: { home: number; away: number };
}
export function scoreboardAt(rec: Recording, t: number): Scoreboard {
  const loc = locate(rec, t), i = loc.playIndex, p = rec.plays[i];
  if (loc.phase === 'play') {
    const prev = rec.plays[i - 1], u = p.duration > 0 ? Math.min(1, Math.max(0, (t - p.startT) / p.duration)) : 1;
    const clock = p.clockBefore === undefined || p.clockAfter === undefined ? undefined : p.clockBefore - (p.clockBefore - p.clockAfter) * u;
    return { ...p.scoreBefore, down: p.down, distance: p.distance, losX: p.losX, firstDownX: p.firstDownX, offense: p.offense, attack: attackDir(p), lastSummary: prev?.summary ?? '',
      quarter: p.quarter, clock, timeouts: prev?.timeouts ?? p.timeouts };
  }
  const next = rec.plays[i + 1] ?? p;
  // Between plays the clock runs on (or not) toward the next snap's clock, over the gap.
  let clock = p.clockAfter;
  if (clock !== undefined && next !== p && next.clockBefore !== undefined && next.quarter === p.quarter) { const g = gapLength(rec, i), u = g > 0 ? Math.min(1, loc.local / g) : 1; clock = clock - (clock - next.clockBefore) * u; }
  return { ...p.scoreAfter, down: next.down, distance: next.distance, losX: next.losX, firstDownX: next.firstDownX, offense: next.offense, attack: attackDir(next), lastSummary: p.summary,
    quarter: p.quarter, clock, timeouts: p.timeouts };
}

/** A short card shown over the cut between plays: a score, a change of possession, a timeout, the two-minute warning or a break. */
export function cardAt(rec: Recording, t: number): string | null {
  const first = rec.plays[0];
  if (first && t < first.startT && 'weather' in rec) return matchupText(rec as GameRecord).join(String.fromCharCode(10));
  const loc = locate(rec, t), p = rec.plays[loc.playIndex], kind = p.gap?.kind;
  if (loc.phase !== 'between' || !kind || !CARDS.has(kind)) return null;
  if (p.kind === 'marker') return p.summary;
  const next = rec.plays[loc.playIndex + 1], team = (s: 'home' | 'away') => (s === 'home' ? rec.home : rec.away);
  if (kind === 'score' && p.score) return `${team(p.score.side).nickname}: ${p.score.kind === 'fieldGoal' ? 'field goal' : p.score.kind.replace(/([A-Z])/g, ' $1').toLowerCase()}`;
  if (kind === 'change' && next) return `${team(next.offense).nickname} ball`;
  return null;
}

/** "m:ss" for a game clock in seconds. */
export const clockText = (s: number) => { const c = Math.max(0, Math.ceil(s - 1e-6)); return `${Math.floor(c / 60)}:${String(c % 60).padStart(2, '0')}`; };

/** The matchup card's lines: who plays where, and the conditions (the scoreboard never shows the weather). */
export function matchupText(rec: GameRecord): string[] {
  const s = rec.site, w = rec.weather, place = [s.city, ...(s.state ? [s.state] : []), ...(s.state && s.country === 'USA' ? [] : [s.country])].join(', ');
  const sky = w.sky === 'rain' || w.sky === 'snow' ? [`${w.sky}, ${w.intensity < 0.5 ? 'light' : 'heavy'}`] : [];
  const weather = w.roof === 'dome' ? 'Indoors (dome)' : [`${Math.round(w.tempF)}°F`, ...sky, ...(w.windMph >= 5 ? [`wind ${Math.round(w.windMph)} mph`] : [])].join(' · ');
  return [`${rec.away.city} ${rec.away.nickname} at ${rec.home.city} ${rec.home.nickname}`, place, weather];
}

/** Game minutes played at broadcast time t (overtime keeps counting past 60). */
function gameMinutes(rec: Recording, t: number): number {
  const b = scoreboardAt(rec, t);
  if (b.quarter === undefined || b.clock === undefined || (rec.plays[0] && t < rec.plays[0].startT)) return 0;
  return (b.quarter - 1) * 15 + (15 - b.clock / 60);
}
/** How much of the field snow covers at broadcast time t, 0..0.85: it builds up with the game clock, faster in heavier snow. */
export function snowCover(rec: Recording, t: number): number {
  const w = (rec as Partial<GameRecord>).weather;
  if (!w || w.sky !== 'snow' || w.roof === 'dome') return 0;
  return Math.min(0.85, Math.max(0, w.intensity * (gameMinutes(rec, t) / 60) * 1.3));
}
/** How hard it rains, 0..1 (0 indoors or when it isn't raining). */
export function rainLevel(rec: Recording): number {
  const w = (rec as Partial<GameRecord>).weather;
  return w && w.sky === 'rain' && w.roof !== 'dome' ? w.intensity : 0;
}
