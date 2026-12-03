import { generateLeague } from '@fgm/people';
import { MAX_PLAY_SECONDS } from './constants.js';
import { simulatePlay, type PlayResult } from './play.js';
import type { DefenseCall, Library, OffensePlay } from './playbook/schema.js';

/** Plan invariants for one play. Returns human-readable violations (empty = clean). losX is the offense's yard line. */
export function checkInvariants(r: PlayResult, losX = 30): string[] {
  const bad: string[] = [];
  if (r.actors.filter(a => a.side === 'O').length !== 11 || r.actors.filter(a => a.side === 'D').length !== 11) bad.push('not 11 per side');
  if (!(r.deadAt <= MAX_PLAY_SECONDS)) bad.push(`play did not end (${r.deadAt})`);
  for (let k = 0; k < r.frames.length; k++) {
    const f = r.frames[k], g = r.frames[k - 1];
    if (f.pos.length !== 44) { bad.push(`frame ${k}: ${f.pos.length / 2} actors`); continue; }
    for (let i = 0; i < 22; i++) {
      const x = f.pos[2 * i], y = f.pos[2 * i + 1], id = r.actors[i].id;
      if (!Number.isFinite(x) || !Number.isFinite(y)) { bad.push(`${id} non-finite at ${f.t}`); continue; }
      if (Math.abs(y) > 30) bad.push(`${id} |y| ${y.toFixed(1)} at ${f.t}`);
      if (losX + x < -15 || losX + x > 115) bad.push(`${id} x ${(losX + x).toFixed(1)} at ${f.t}`);
      if (g && f.t > g.t) { const v = Math.hypot(x - g.pos[2 * i], y - g.pos[2 * i + 1]) / (f.t - g.t); if (v > r.actors[i].lim.vmax * 1.15) bad.push(`${id} speed ${v.toFixed(2)} at ${f.t}`); }
    }
    if (bad.length > 5) break;
  }
  return bad;
}

export interface FamilyStats { n: number; yards: number; airYards: number; comp: number; att: number; sacks: number; timeouts: number }
export interface SmokeReport { runs: number; failures: { playId: string; callId: string; seed: number; error: string }[]; byFamily: Record<string, FamilyStats> }
export interface SmokeOptions { offense: 'all' | 'perConcept'; defense: 'all' | 'perTemplate'; opponents: number; seed: number }

const firstBy = <T>(xs: T[], key: (x: T) => string) => { const seen = new Set<string>(); return xs.filter(x => { const k = key(x); if (seen.has(k)) return false; seen.add(k); return true; }); };

/** Run every chosen offensive play against `opponents` calls and every chosen call against `opponents` plays; record failures and per-family numbers. */
export async function smokeLibrary(lib: Library, o: SmokeOptions, onProgress?: (done: number, total: number) => void): Promise<SmokeReport> {
  const L = generateLeague(7, 16);
  const off = o.offense === 'all' ? lib.offense : firstBy(lib.offense, p => p.conceptId ?? p.id);
  const def = o.defense === 'all' ? lib.defense : firstBy(lib.defense, d => d.id.split('/')[1] ?? d.id);
  const pairs: [OffensePlay, DefenseCall][] = [];
  off.forEach((p, i) => { for (let k = 0; k < o.opponents; k++) pairs.push([p, lib.defense[(i * 7 + k * 31 + o.seed) % lib.defense.length]]); });
  def.forEach((d, i) => { for (let k = 0; k < o.opponents; k++) pairs.push([lib.offense[(i * 11 + k * 37 + o.seed) % lib.offense.length], d]); });
  const rep: SmokeReport = { runs: 0, failures: [], byFamily: {} };
  for (let i = 0; i < pairs.length; i++) {
    if (i % 50 === 0) { await new Promise<void>(r => setImmediate(r)); onProgress?.(i, pairs.length); }
    const [p, d] = pairs[i], seed = o.seed * 100003 + i, a = i % L.teams.length, b = (a + 1 + (i % (L.teams.length - 1))) % L.teams.length;
    const goal = p.fits?.includes('goalLine') && !p.fits.includes('firstDown'), sy = p.family === 'shortYardage';
    const losX = goal ? 97 : 30, down = sy ? 3 : 1, distance = sy ? 1 : goal ? 3 : 10;
    rep.runs++;
    try {
      const r = simulatePlay({ offense: L.teams[a], defense: L.teams[b], play: p, call: d, flip: i % 2 === 1, losX, losY: [-3.08, 0, 3.08][i % 3],
        down: down as 1 | 3, distance, fatigue: new Map(), library: lib, seed });
      const bad = checkInvariants(r, losX);
      if (bad.length) rep.failures.push({ playId: p.id, callId: d.id, seed, error: bad.slice(0, 3).join('; ') });
      const fs = (rep.byFamily[p.family ?? 'core'] ??= { n: 0, yards: 0, airYards: 0, comp: 0, att: 0, sacks: 0, timeouts: 0 }), out = r.outcome;
      fs.n++; fs.yards += out.yards;
      if (r.deadAt >= MAX_PLAY_SECONDS) fs.timeouts++;
      if (out.stats.sack) fs.sacks++;
      if (out.stats.passAtt) fs.att++;
      if (out.stats.completion) {
        fs.comp++;
        const c = r.events.find(e => e.kind === 'catch'), f = c && r.frames.reduce((m, x) => (Math.abs(x.t - c.t) < Math.abs(m.t - c.t) ? x : m));
        if (f && f.holder >= 0) fs.airYards += f.pos[2 * f.holder];
      }
    } catch (e) {
      rep.failures.push({ playId: p.id, callId: d.id, seed, error: e instanceof Error ? e.message : String(e) });
    }
  }
  onProgress?.(pairs.length, pairs.length);
  return rep;
}
