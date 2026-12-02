import { decodeFrame, framePositions, type ActorMeta, type PlayRecord, type Recording } from '@fgm/sim';

export type Phase = 'play' | 'between' | 'end';
const WALK = 4; // yd/s between plays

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

export interface View { pos: Float32Array; ball: [number, number, number]; holder: number; play: PlayRecord; actors: ActorMeta[]; phase: Phase; local: number }

export function positionsAt(rec: Recording, t: number): View {
  const loc = locate(rec, t), p = rec.plays[loc.playIndex];
  if (loc.phase === 'play' && p.frames.length) { const f = framePositions(p, loc.local); return { ...f, play: p, actors: p.actors, phase: 'play', local: loc.local }; }
  const from = realBefore(rec, loc.playIndex), to = loc.phase === 'end' ? undefined : realAfter(rec, loc.playIndex + 1);
  if (!from) { const n = to ?? p; const f = decodeFrame(n.frames[0] ?? []); return { ...f, play: n, actors: n.actors, phase: loc.phase, local: 0 }; }
  const last = decodeFrame(from.frames.at(-1)!);
  if (!to) return { pos: last.pos, ball: last.ball, holder: last.holder, play: p, actors: from.actors, phase: loc.phase, local: loc.local };
  // Walk everyone from where the last play ended to where they line up next.
  const first = decodeFrame(to.frames[0]), elapsed = loc.phase === 'play' ? 0 : loc.local;
  const src = new Map(from.actors.map((a, i) => [a.playerId, i]));
  const pos = new Float32Array(44);
  to.actors.forEach((a, k) => {
    const tx = first.pos[2 * k], ty = first.pos[2 * k + 1], s = src.get(a.playerId);
    const sx = s === undefined ? tx : last.pos[2 * s], sy = s === undefined ? ty : last.pos[2 * s + 1];
    const d = Math.hypot(tx - sx, ty - sy), u = d < 1e-9 ? 1 : Math.min(1, (WALK * elapsed) / d);
    pos[2 * k] = sx + (tx - sx) * u; pos[2 * k + 1] = sy + (ty - sy) * u;
  });
  return { pos, ball: first.ball, holder: -1, play: p, actors: to.actors, phase: loc.phase, local: loc.local };
}

export interface Scoreboard { home: number; away: number; down: number; distance: number; losX: number; firstDownX: number; offense: 'home' | 'away'; lastSummary: string }
export function scoreboardAt(rec: Recording, t: number): Scoreboard {
  const loc = locate(rec, t), p = rec.plays[loc.playIndex];
  if (loc.phase === 'play') {
    const prev = rec.plays[loc.playIndex - 1];
    return { ...p.scoreBefore, down: p.down, distance: p.distance, losX: p.losX, firstDownX: p.firstDownX, offense: p.offense, lastSummary: prev?.summary ?? '' };
  }
  const next = rec.plays[loc.playIndex + 1] ?? p;
  return { ...p.scoreAfter, down: next.down, distance: next.distance, losX: next.losX, firstDownX: next.firstDownX, offense: next.offense, lastSummary: p.summary };
}
