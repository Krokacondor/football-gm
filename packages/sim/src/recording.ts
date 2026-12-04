import type { Position } from '@fgm/core';
import type { TeamColors } from '@fgm/people';
import type { Check } from './checks.js';
import type { GapKind } from './game/pace.js';
import type { PlayEnd, PlayResult } from './play.js';

export interface TeamMeta { id: string; city: string; nickname: string; abbreviation: string; colors: TeamColors }
export interface ActorMeta { id: string; playerId: string; name: string; pos: Position; side: 'home' | 'away' }
export type PlayKind = 'play' | 'abstractPunt' | 'special' | 'marker';
export type PlayPhase = 'scrimmage' | 'kickoff' | 'punt' | 'fieldGoal' | 'try' | 'kneel' | 'spike';
export type ScoreKind = 'touchdown' | 'fieldGoal' | 'extraPoint' | 'twoPoint' | 'safety' | 'defensiveTwo';
/** One timed play. Coordinates are absolute: x = yards from the HOME team's goal line (−10..110), y lateral. */
export interface PlayRecord {
  index: number; kind: PlayKind; startT: number; duration: number; t0: number;
  offense: 'home' | 'away'; down: number; distance: number; losX: number; firstDownX: number;
  offenseCall: { id: string; name: string }; defenseCall: { id: string; name: string };
  actors: ActorMeta[];
  hz: number;
  /** Each frame: [x0,y0,…,x21,y21, bx,by,bz, holder] as integers ×20 (holder raw, −1 = none). */
  frames: number[][];
  events: { t: number; kind: string; actor?: number }[];
  checks: Check[];
  result: PlayEnd | 'abstractPunt'; yards: number; summary: string;
  scoreBefore: { home: number; away: number }; scoreAfter: { home: number; away: number }; drive: number;
  /** The broadcast gap after this record, before the next snap (broadcast seconds, not game time). Recordings from before format 2 may lack it. */
  gap?: { kind: GapKind; seconds: number };
  // Format 2 (full games) only:
  quarter?: number; clockBefore?: number; clockAfter?: number; timeouts?: { home: number; away: number }; phase?: PlayPhase;
  flags?: { foul: string; side: 'home' | 'away'; player: string; accepted: boolean }[];
  /** Points this record put on the board, and for whom. */
  score?: { side: 'home' | 'away'; kind: ScoreKind };
  /** Format 2: +1 when the offense attacks toward x = 100 this period, −1 otherwise (teams change goals after the 1st and 3rd quarters). */
  attack?: 1 | -1;
  /** Format 2: what happened before the snap. `motion` and `alert.player` are actor indexes. */
  presnap?: { motion?: number; disguised?: boolean; audible?: { from: string; to: string }; protectionMiss?: boolean; defCheck?: { from: string; to: string };
    alert?: { player: number; kind: 'run' | 'pass' | 'screen'; correct: boolean }; rotation?: boolean };
}
export interface Recording { format: 1 | 2; engineVersion: string; seed: number; league: { seed: number; teamCount: number }; home: TeamMeta; away: TeamMeta; plays: PlayRecord[] }

export const SCALE = 20, HZ = 10;
const SUB = 3; // engine runs at 30 Hz; keep every third frame

export interface EncodeCtx {
  index: number; startT: number; offense: 'home' | 'away'; losX: number; down: number; distance: number;
  scoreBefore: { home: number; away: number }; drive: number; summary: string; names: ReadonlyMap<string, string>;
  /** +1 when the offense attacks toward x = 100 (home), −1 otherwise. */
  dir: 1 | -1;
}
export function encodePlay(r: PlayResult, c: EncodeCtx): PlayRecord {
  const losAbs = c.dir > 0 ? c.losX : 100 - c.losX;
  const X = (x: number) => Math.round((losAbs + c.dir * x) * SCALE), Y = (y: number) => Math.round(c.dir * y * SCALE);
  const kept = r.frames.filter((_, i) => i % SUB === 0 || i === r.frames.length - 1);
  const frames = kept.map(f => { const row: number[] = []; for (let i = 0; i < 22; i++) row.push(X(f.pos[2 * i]), Y(f.pos[2 * i + 1])); row.push(X(f.ball[0]), Y(f.ball[1]), Math.round(f.ball[2] * SCALE), f.holder); return row; });
  const index = new Map(r.actors.map((a, i) => [a.id, i]));
  const offSide = c.offense, defSide = c.offense === 'home' ? 'away' : 'home';
  return {
    index: c.index, kind: 'play', startT: c.startT, duration: kept.at(-1)!.t - kept[0].t, t0: kept[0].t,
    offense: c.offense, attack: c.dir, down: c.down, distance: c.distance, losX: losAbs, firstDownX: c.dir > 0 ? Math.min(100, c.losX + c.distance) : Math.max(0, 100 - c.losX - c.distance),
    offenseCall: { id: '', name: '' }, defenseCall: { id: '', name: '' },
    actors: r.actors.map(a => ({ id: a.id, playerId: a.playerId, name: c.names.get(a.playerId) ?? a.playerId, pos: a.pos, side: a.side === 'O' ? offSide : defSide })),
    hz: HZ, frames,
    events: r.events.map(e => ({ t: e.t, kind: e.kind, actor: e.actor ? index.get(e.actor) : undefined })),
    checks: r.checks, result: r.outcome.end, yards: r.outcome.yards, summary: c.summary,
    scoreBefore: c.scoreBefore, scoreAfter: c.scoreBefore, drive: c.drive, gap: { kind: 'huddle', seconds: 1.5 },
  };
}

export function decodeFrame(row: number[]): { pos: Float32Array; ball: [number, number, number]; holder: number } {
  const pos = new Float32Array(44);
  for (let i = 0; i < 44; i++) pos[i] = row[i] / SCALE;
  return { pos, ball: [row[44] / SCALE, row[45] / SCALE, row[46] / SCALE], holder: row[47] };
}

/** Positions at local play time t (seconds, same clock as events), linearly interpolated. */
export function framePositions(p: PlayRecord, t: number): { pos: Float32Array; ball: [number, number, number]; holder: number } {
  if (p.frames.length === 0) return { pos: new Float32Array(44), ball: [p.losX, 0, 0], holder: -1 };
  const u = (t - p.t0) * p.hz, i = Math.max(0, Math.min(p.frames.length - 1, Math.floor(u))), j = Math.min(p.frames.length - 1, i + 1), f = Math.max(0, Math.min(1, u - i));
  const a = decodeFrame(p.frames[i]), b = decodeFrame(p.frames[j]);
  const pos = new Float32Array(44);
  for (let k = 0; k < 44; k++) pos[k] = a.pos[k] + (b.pos[k] - a.pos[k]) * f;
  return { pos, ball: [a.ball[0] + (b.ball[0] - a.ball[0]) * f, a.ball[1] + (b.ball[1] - a.ball[1]) * f, a.ball[2] + (b.ball[2] - a.ball[2]) * f], holder: f < 0.5 ? a.holder : b.holder };
}
