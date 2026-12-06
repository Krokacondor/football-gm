import type { Position } from '@fgm/core';
import type { GamePlayRecord, GameRecord } from '../game/game.js';
import type { Side } from '../game/state.js';
import { DISTRIBUTIONS, NFL_FOULS_PER_TEAM, TARGETS, type DistributionId, type Target, type TargetId } from './targets.js';

/**
 * Calibration measures (spec §13), defined as nflverse defines them so the numbers compare:
 * an offensive play is a pass, run, sack or scramble that counted (no kneels, spikes, or snaps wiped out by an accepted foul);
 * a dropback threw, threw it away, was sacked or scrambled; attempts are throws and throwaways; scrambles are carries.
 */
export type DistanceBand = '1' | '2-3' | '4-6' | '7+';
export type FgBand = '<30' | '30-39' | '40-49' | '50+';
export interface TeamGameLine {
  side: Side; teamId: string; opponentId: string; home: boolean; points: number; opponentPoints: number;
  plays: number; drives: number; dropbacks: number; attempts: number; completions: number; passYards: number; sacks: number; interceptions: number;
  scrambles: number; throwaways: number; carries: number; designedRuns: number; rushYards: number; stuffs: number; runs20: number; passes20: number; fumblesLost: number;
  thirdDowns: number; thirdConverted: number; thirdDistances: number[]; fourthTries: number; fourthByDistance: Record<DistanceBand, number>;
  fga: number; fgm: number; fgByBand: Record<FgBand, { att: number; made: number }>; pats: number; patsMade: number;
  penalties: number; penaltiesByFoul: Record<string, number>; flagsByFoul: Record<string, number>; timeToThrowSum: number; throws: number; sackTimeSum: number;
  targetsByPosition: Record<string, number>;
  /** Plan E task 8 diagnostics: regulation plays; 3rd/4th-down tries and conversions by distance (1–15+); 4th-down choices keyed 'band|zone|choice'; tempo per snap; trailing-late snaps. */
  regPlays: number; convAtt: number[]; convMade: number[]; fourthChoices: Record<string, number>; tempo: Record<string, number>;
  lateTrailSnaps: number; lateTrailPasses: number; lateTrailHurry: number;
  kickReturns: number; kickReturnFumblesLost: number; punts: number; puntNetSum: number; puntNets: number;
}
export interface PlayerSeasonLine {
  playerId: string; teamId: string; position: Position; passYards: number; passTds: number; carries: number; rushYards: number; rushTds: number;
  receptions: number; recYards: number; recTds: number; sacks: number; interceptions: number;
}
export interface GameMeasure {
  lines: [TeamGameLine, TeamGameLine]; overtime: boolean;
  weather: { roof: 'dome' | 'open'; sky: 'clear' | 'cloudy' | 'rain' | 'snow'; windMph: number };
  players: PlayerSeasonLine[];
}

const other = (s: Side): Side => (s === 'home' ? 'away' : 'home');
const distanceBand = (d: number): DistanceBand => (d <= 1 ? '1' : d <= 3 ? '2-3' : d <= 6 ? '4-6' : '7+');
/** The offense's own yard line: records keep losX on the absolute field, `attack` gives the direction. */
const ownSpot = (p: GamePlayRecord) => ((p.attack ?? 1) < 0 ? 100 - p.losX : p.losX);
const fgBand = (y: number): FgBand => (y < 30 ? '<30' : y < 40 ? '30-39' : y < 50 ? '40-49' : '50+');
const emptyLine = (side: Side, g: GameRecord): TeamGameLine => ({
  side, teamId: g[side].id, opponentId: g[other(side)].id, home: side === 'home', points: g.final[side], opponentPoints: g.final[other(side)],
  plays: 0, drives: 0, dropbacks: 0, attempts: 0, completions: 0, passYards: 0, sacks: 0, interceptions: 0, scrambles: 0, throwaways: 0,
  carries: 0, designedRuns: 0, rushYards: 0, stuffs: 0, runs20: 0, passes20: 0, fumblesLost: 0, thirdDowns: 0, thirdConverted: 0, thirdDistances: [],
  fourthTries: 0, fourthByDistance: { '1': 0, '2-3': 0, '4-6': 0, '7+': 0 }, fga: 0, fgm: 0,
  fgByBand: { '<30': { att: 0, made: 0 }, '30-39': { att: 0, made: 0 }, '40-49': { att: 0, made: 0 }, '50+': { att: 0, made: 0 } }, pats: 0, patsMade: 0,
  penalties: 0, penaltiesByFoul: {}, flagsByFoul: {}, timeToThrowSum: 0, throws: 0, sackTimeSum: 0, targetsByPosition: {},
  regPlays: 0, convAtt: Array(16).fill(0), convMade: Array(16).fill(0), fourthChoices: {}, tempo: {}, lateTrailSnaps: 0, lateTrailPasses: 0, lateTrailHurry: 0,
  kickReturns: 0, kickReturnFumblesLost: 0, punts: 0, puntNetSum: 0, puntNets: 0,
});
/** Field zone of an offense-relative spot (own yard line = spot). */
export const zoneOf = (spot: number) => (spot < 40 ? 'own' : spot < 60 ? 'mid' : 'opp');
const spotFromText = (t: string) => (t === 'the 50' ? 50 : t.startsWith('their own ') ? Number(t.slice(10)) : 100 - Number(t.replace('the opponent ', '')));

/** One game reduced to per-team lines, conditions and per-player production (the record can then be dropped). */
export function measureGame(g: GameRecord): GameMeasure {
  const L: Record<Side, TeamGameLine> = { home: emptyLine('home', g), away: emptyLine('away', g) };
  const drives: Record<Side, Set<number>> = { home: new Set(), away: new Set() };
  const players = new Map<string, PlayerSeasonLine>();
  const player = (id: string, side: Side, pos: Position) => {
    let p = players.get(id);
    if (!p) players.set(id, (p = { playerId: id, teamId: g[side].id, position: pos, passYards: 0, passTds: 0, carries: 0, rushYards: 0, rushTds: 0, receptions: 0, recYards: 0, recTds: 0, sacks: 0, interceptions: 0 }));
    return p;
  };
  const posOf = new Map<string, { pos: Position; side: Side }>();
  const next = (i: number, f: (p: GamePlayRecord) => boolean) => { for (let j = i + 1; j < g.plays.length; j++) if (f(g.plays[j])) return g.plays[j]; return undefined; };
  let overtime = false;

  g.plays.forEach((p, i) => {
    if ((p.quarter ?? 0) > 4) overtime = true;
    for (const a of p.actors) posOf.set(a.playerId, { pos: a.pos, side: a.side });
    for (const f of p.flags ?? []) { const l = L[f.side]; l.flagsByFoul[f.foul] = (l.flagsByFoul[f.foul] ?? 0) + 1; }
    for (const f of p.flags ?? []) if (f.accepted) { const l = L[f.side]; l.penalties++; l.penaltiesByFoul[f.foul] = (l.penaltiesByFoul[f.foul] ?? 0) + 1; }
    const off = L[p.offense], def = L[other(p.offense)], ev = p.events.map(e => e.kind), at = (k: string) => p.events.find(e => e.kind === k);
    const actorAt = (k: string) => { const e = at(k); return e?.actor !== undefined ? p.actors[e.actor] : undefined; };

    if (p.phase === 'fieldGoal') {
      const yards = 100 - ownSpot(p) + 17, made = p.score?.kind === 'fieldGoal', b = off.fgByBand[fgBand(yards)];
      off.fga++; b.att++; if (made) { off.fgm++; b.made++; }
      return;
    }
    if (p.phase === 'try' && p.kind === 'special') { off.pats++; if (p.score?.kind === 'extraPoint') off.patsMade++; return; }
    if (p.phase === 'kickoff') {
      // A returned kick (caught or muffed by the receivers) lost when the kicking team has the next snap.
      if (ev.includes('catch') || ev.includes('muff')) {
        const kept = next(i, q => q.phase === 'scrimmage' || q.phase === 'punt' || q.phase === 'fieldGoal');
        def.kickReturns++; if (kept && kept.offense === p.offense && !p.score) { def.kickReturnFumblesLost++; def.fumblesLost++; }
      }
      return;
    }
    if (p.phase === 'punt') {
      off.punts++;
      const n = next(i, q => q.phase === 'scrimmage' || q.phase === 'punt' || q.phase === 'fieldGoal');
      if (!n || p.score) return;
      if (n.offense === p.offense) { if (ev.includes('catch') || ev.includes('muff')) def.fumblesLost++; return; }
      off.puntNetSum += 100 - ownSpot(n) - ownSpot(p); off.puntNets++;
      return;
    }
    if (p.phase !== 'scrimmage' || p.kind !== 'play' || !ev.includes('snap')) return;
    drives[p.offense].add(p.drive);
    if ((p.flags ?? []).some(f => f.accepted)) return;   // a snap wiped out by an accepted foul is not a play (nflverse no_play)

    off.plays++;
    const snapT = at('snap')?.t ?? 0, scramble = ev.includes('scramble'), sack = p.result === 'sack' || ev.includes('sack');
    const threw = ev.includes('throw') || ev.includes('throwaway'), dropback = threw || sack || scramble;
    const td = p.score?.side === p.offense && p.score.kind === 'touchdown';
    if (p.quarter <= 4) off.regPlays++;
    off.tempo[p.tempo ?? 'huddle'] = (off.tempo[p.tempo ?? 'huddle'] ?? 0) + 1;
    if (p.down >= 3) { const d = Math.min(15, Math.max(1, p.distance)); off.convAtt[d]++; if (p.yards >= p.distance || td) off.convMade[d]++; }
    const lead = p.scoreBefore[p.offense] - p.scoreBefore[other(p.offense)];
    if (p.quarter === 4 && p.clockBefore <= 120 && lead <= -1 && lead >= -16) { off.lateTrailSnaps++; if (dropback) off.lateTrailPasses++; if (p.tempo === 'hurry') off.lateTrailHurry++; }
    if (p.down === 3) { off.thirdDowns++; off.thirdDistances.push(p.distance); if (p.yards >= p.distance || td) off.thirdConverted++; }
    if (p.down === 4) { off.fourthTries++; off.fourthByDistance[distanceBand(p.distance)]++; }
    if (dropback) off.dropbacks++;
    if (sack) {
      off.sacks++; off.sackTimeSum += (at('sack')?.t ?? snapT) - snapT;
      const d = actorAt('sack'); if (d) player(d.playerId, d.side, d.pos).sacks++;
      return;
    }
    if (threw) {
      off.attempts++; off.throws++; off.timeToThrowSum += (at('throw') ?? at('throwaway'))!.t - snapT;
      if (ev.includes('throwaway')) { off.throwaways++; return; }
      const r = actorAt('throw'); if (r) off.targetsByPosition[r.pos === 'FB' ? 'RB' : r.pos] = (off.targetsByPosition[r.pos === 'FB' ? 'RB' : r.pos] ?? 0) + 1;
      if (ev.includes('catch') && p.result !== 'interception') { off.completions++; off.passYards += p.yards; if (p.yards >= 20) off.passes20++; }
      if (p.result === 'interception' || ev.includes('interception')) { off.interceptions++; const d = actorAt('interception'); if (d) player(d.playerId, d.side, d.pos).interceptions++; }
      return;
    }
    off.carries++; off.rushYards += p.yards; if (p.yards >= 20) off.runs20++;
    if (scramble) { off.scrambles++; return; }
    off.designedRuns++; if (p.yards <= 0) off.stuffs++;
  });

  for (const d of g.decisions) {
    const m = d.kind === 'fourthDown' ? /^(Went for it|Punted|Kicked a field goal) on 4th and (\d+) at (.+?) \(/.exec(d.note) : null;
    if (!m) continue;
    const choice = m[1] === 'Went for it' ? 'go' : m[1] === 'Punted' ? 'punt' : 'fieldGoal', key = `${distanceBand(Number(m[2]))}|${zoneOf(spotFromText(m[3]))}|${choice}`;
    L[d.side].fourthChoices[key] = (L[d.side].fourthChoices[key] ?? 0) + 1;
  }
  for (const s of ['home', 'away'] as Side[]) { L[s].drives = drives[s].size; L[s].fumblesLost += Math.max(0, g.box[s].turnovers - L[s].interceptions); }
  const credit = (bucket: GameRecord['box']['passing'], add: (p: PlayerSeasonLine, l: (typeof bucket)[string]) => void) => {
    for (const [id, l] of Object.entries(bucket)) { const m = posOf.get(id); add(player(id, l.side, m?.pos ?? 'WR'), l); }
  };
  credit(g.box.passing, (p, l) => { p.passYards += l.yds; p.passTds += l.td; });
  credit(g.box.rushing, (p, l) => { p.carries += l.car; p.rushYards += l.yds; p.rushTds += l.td; });
  credit(g.box.receiving, (p, l) => { p.receptions += l.rec; p.recYards += l.yds; p.recTds += l.td; });
  return { lines: [L.home, L.away], overtime, weather: { roof: g.weather.roof, sky: g.weather.sky, windMph: g.weather.windMph }, players: [...players.values()] };
}

export interface CalibrationSummary {
  games: number; perTeam: Record<TargetId, number>; distributions: Record<DistributionId, number>;
  diagnostics: Record<string, number | Record<string, number>>;
}
const sum = <T>(xs: readonly T[], f: (x: T) => number) => xs.reduce((a, x) => a + f(x), 0);
const pct = (a: number, b: number) => (b > 0 ? (100 * a) / b : 0);
const range16 = () => Array.from({ length: 16 }, (_, i) => i);
export const median = (xs: readonly number[]) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export function summarize(ms: readonly GameMeasure[]): CalibrationSummary {
  const lines = ms.flatMap(m => m.lines), n = Math.max(1, lines.length), per = (f: (l: TeamGameLine) => number) => sum(lines, f) / n, S = (f: (l: TeamGameLine) => number) => sum(lines, f);
  const totals = ms.map(m => m.lines[0].points + m.lines[1].points), margins = ms.map(m => Math.abs(m.lines[0].points - m.lines[1].points));
  const decided = ms.filter(m => m.lines[0].points !== m.lines[1].points), homeWins = decided.filter(m => m.lines.find(l => l.home)!.points > m.lines.find(l => !l.home)!.points);
  const targets = S(l => sum(Object.values(l.targetsByPosition), x => x)), share = (pos: string) => pct(S(l => l.targetsByPosition[pos] ?? 0), targets);
  const band = (b: FgBand) => pct(S(l => l.fgByBand[b].made), S(l => l.fgByBand[b].att));
  const perFoul = (pick: (l: TeamGameLine) => Record<string, number>) => { const o: Record<string, number> = {}; for (const l of lines) for (const [k, v] of Object.entries(pick(l))) o[k] = (o[k] ?? 0) + v / n; return o; };
  const fouls = perFoul(l => l.penaltiesByFoul), flagged = perFoul(l => l.flagsByFoul);
  return {
    games: ms.length,
    perTeam: {
      points: per(l => l.points), plays: per(l => l.plays), compPct: pct(S(l => l.completions), S(l => l.attempts)), ypa: S(l => l.passYards) / Math.max(1, S(l => l.attempts)),
      sacks: per(l => l.sacks), intPct: pct(S(l => l.interceptions), S(l => l.attempts)), ypc: S(l => l.rushYards) / Math.max(1, S(l => l.carries)),
      runs20: pct(S(l => l.runs20), S(l => l.carries)), passes20: pct(S(l => l.passes20), S(l => l.attempts)), fumblesLost: per(l => l.fumblesLost),
      thirdDown: pct(S(l => l.thirdConverted), S(l => l.thirdDowns)), fourthTries: per(l => l.fourthTries), fgPct: pct(S(l => l.fgm), S(l => l.fga)), fga: per(l => l.fga),
      penalties: per(l => l.penalties), homeWin: pct(homeWins.length, decided.length),
    },
    distributions: {
      totalMedian: median(totals), totalsUnder30: pct(totals.filter(x => x < 30).length, ms.length), totals60: pct(totals.filter(x => x >= 60).length, ms.length),
      marginMedian: median(margins), blowouts: pct(margins.filter(x => x >= 21).length, ms.length), oneScore: pct(margins.filter(x => x <= 8).length, ms.length),
      overtime: pct(ms.filter(m => m.overtime).length, ms.length),
      sackPerDropback: pct(S(l => l.sacks), S(l => l.dropbacks)), scramblePerDropback: pct(S(l => l.scrambles), S(l => l.dropbacks)),
      stuffRate: pct(S(l => l.stuffs), S(l => l.designedRuns)), drives: per(l => l.drives), thirdDistance: median(lines.flatMap(l => l.thirdDistances)),
      fourthLong: per(l => l.fourthByDistance['7+']), shareWR: share('WR'), shareTE: share('TE'), shareRB: share('RB'),
      fg40: band('40-49'), fg50: band('50+'), krFumble: pct(S(l => l.kickReturnFumblesLost), S(l => l.kickReturns)),
    },
    diagnostics: {
      timeToThrow: S(l => l.timeToThrowSum) / Math.max(1, S(l => l.throws)), sackTime: S(l => l.sackTimeSum) / Math.max(1, S(l => l.sacks)),
      throwawayPct: pct(S(l => l.throwaways), S(l => l.dropbacks)), patPct: pct(S(l => l.patsMade), S(l => l.pats)),
      puntNet: S(l => l.puntNetSum) / Math.max(1, S(l => l.puntNets)), puntsPerTeam: per(l => l.punts), kickReturnsPerTeam: per(l => l.kickReturns),
      fourthByDistance: Object.fromEntries((['1', '2-3', '4-6', '7+'] as DistanceBand[]).map(b => [b, per(l => l.fourthByDistance[b])])),
      fgByBand: Object.fromEntries((['<30', '30-39', '40-49', '50+'] as FgBand[]).map(b => [b, band(b)])),
      penaltiesByFoul: fouls, flagsByFoul: flagged,
      clockPerPlay: 1800 / Math.max(1, per(l => l.regPlays)),
      conversionByDistance: Object.fromEntries(range16().slice(1).map(d => [d === 15 ? '15+' : String(d), pct(S(l => l.convMade[d]), S(l => l.convAtt[d]))])),
      fourthChoices: perFoul(l => l.fourthChoices),
      tempoShare: Object.fromEntries(['huddle', 'hurry', 'milk'].map(t => [t, pct(S(l => l.tempo[t] ?? 0), S(l => sum(Object.values(l.tempo), x => x)))])),
      lateTrailPassPct: pct(S(l => l.lateTrailPasses), S(l => l.lateTrailSnaps)), lateTrailHurryPct: pct(S(l => l.lateTrailHurry), S(l => l.lateTrailSnaps)),
      acceptanceShare: pct(sum(Object.values(fouls), x => x), sum(Object.values(flagged), x => x)),
    },
  };
}

export interface GradeRow { id: string; label: string; value: number; band: [number, number]; pass: boolean }
const row = (t: Target, value: number): GradeRow => ({ id: t.id, label: t.label, value, band: t.band, pass: value >= t.band[0] && value <= t.band[1] });
/** Every target and distribution, with its value and whether it falls inside the band. */
export function grade(s: CalibrationSummary): GradeRow[] {
  return [...TARGETS.map(t => row(t, s.perTeam[t.id])), ...DISTRIBUTIONS.map(t => row(t, s.distributions[t.id]))];
}

/** Per-foul check (plan E task 7): accepted per team within ±50% of the NFL all-flags rate scaled by the share of flags the sim accepts. */
export function foulRows(d: { penaltiesByFoul: Record<string, number>; acceptanceShare: number }, nfl: Readonly<Record<string, number>> = NFL_FOULS_PER_TEAM): GradeRow[] {
  return Object.entries(nfl).map(([k, rate]) => {
    const t = (rate * d.acceptanceShare) / 100, value = d.penaltiesByFoul[k] ?? 0, band: [number, number] = [0.5 * t, 1.5 * t];
    return { id: `foul.${k}`, label: `${k} accepted per team`, value, band, pass: value >= band[0] && value <= band[1] };
  });
}
