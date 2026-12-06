import { ENGINE_VERSION, foulRows, grade, LEADERS, NFL_FOULS_PER_TEAM, summarize, TARGETS, DISTRIBUTIONS, type GameMeasure, type GradeRow, type LeaderId, type PlayerSeasonLine } from '@fgm/sim';
import type { CalResult } from './runner.js';
import type { UnitResult } from './worker.js';

const inBand = (v: number, b: [number, number]) => Number.isFinite(v) && v >= b[0] && v <= b[1];

/** Mean over complete seasons of the league leader in each category. */
/** Each complete season's per-player totals. */
function seasonLines(units: readonly UnitResult[]): PlayerSeasonLine[][] {
  return units.filter(u => u.complete).map(u => {
    const m = new Map<string, PlayerSeasonLine>();
    for (const g of u.measures) for (const p of g.players) {
      const a = m.get(p.playerId);
      if (!a) { m.set(p.playerId, { ...p }); continue; }
      for (const k of ['passYards', 'passTds', 'carries', 'rushYards', 'rushTds', 'receptions', 'recYards', 'recTds', 'sacks', 'interceptions'] as const) a[k] += p[k];
    }
    return [...m.values()];
  });
}
/** Diagnostic: what each season's rushing, receiving and sack leader did (plan E task 10). */
export function leaderDetail(units: readonly UnitResult[]): string[] {
  const top = (ps: PlayerSeasonLine[], f: (p: PlayerSeasonLine) => number) => ps.reduce((a, p) => (f(p) > f(a) ? p : a));
  return seasonLines(units).map((ps, i) => {
    const r = top(ps, p => p.rushYards), c = top(ps, p => p.recYards), s = top(ps, p => p.sacks);
    return `- season ${i + 1}: rush ${r.position} ${r.carries} car ${r.rushYards} yd (${(r.rushYards / Math.max(1, r.carries)).toFixed(2)}); rec ${c.position} ${c.receptions} rec ${c.recYards} yd; sacks ${s.position} ${s.sacks}`;
  });
}
export function leaderRows(units: readonly UnitResult[]): GradeRow[] {
  const full = units.filter(u => u.complete);
  const stat: Record<LeaderId, (p: PlayerSeasonLine) => number> = {
    passYards: p => p.passYards, passTds: p => p.passTds, rushYards: p => p.rushYards, recYards: p => p.recYards, receptions: p => p.receptions,
    sacks: p => p.sacks, interceptions: p => p.interceptions,
  };
  const seasons = full.map(u => {
    const m = new Map<string, PlayerSeasonLine>();
    for (const g of u.measures) for (const p of g.players) {
      const a = m.get(p.playerId);
      if (!a) { m.set(p.playerId, { ...p }); continue; }
      for (const k of ['passYards', 'passTds', 'carries', 'rushYards', 'rushTds', 'receptions', 'recYards', 'recTds', 'sacks', 'interceptions'] as const) a[k] += p[k];
    }
    return [...m.values()];
  });
  return LEADERS.map(t => {
    const v = seasons.length ? seasons.reduce((a, ps) => a + Math.max(0, ...ps.map(stat[t.id])), 0) / seasons.length : NaN;
    return { id: `leader.${t.id}`, label: t.label, value: v, band: t.band, pass: inBand(v, t.band) };
  });
}

/** The better team (pregame starter average) wins more as the gap grows, and upsets still happen in the largest gaps. */
export const STRENGTH_BANDS = { low: [50, 62] as [number, number], top: [68, 88] as [number, number], upsetsTop: [12, 32] as [number, number] };
export function strengthRows(units: readonly UnitResult[]): { rows: GradeRow[]; table: { tercile: string; gap: string; games: number; betterWins: number }[] } {
  const games = units.flatMap(u => u.measures.map(m => {
    const h = m.lines.find(l => l.home)!, a = m.lines.find(l => !l.home)!, sh = u.strengths[h.teamId], sa = u.strengths[a.teamId];
    const better = sh >= sa ? h : a, worse = better === h ? a : h;
    return { gap: Math.abs(sh - sa), win: better.points > worse.points ? 1 : better.points === worse.points ? 0.5 : 0 };
  })).sort((x, y) => x.gap - y.gap);
  const third = Math.floor(games.length / 3), parts = [games.slice(0, third), games.slice(third, 2 * third), games.slice(2 * third)];
  const rate = (xs: typeof games) => (xs.length ? (100 * xs.reduce((a, g) => a + g.win, 0)) / xs.length : NaN);
  const [low, mid, top] = parts.map(rate);
  const table = parts.map((xs, i) => ({ tercile: ['smallest', 'middle', 'largest'][i], gap: xs.length ? `${xs[0].gap.toFixed(1)}–${xs[xs.length - 1].gap.toFixed(1)}` : '–', games: xs.length, betterWins: rate(xs) }));
  const rows: GradeRow[] = [
    { id: 'strength.low', label: 'Better team wins, smallest gaps %', value: low, band: STRENGTH_BANDS.low, pass: inBand(low, STRENGTH_BANDS.low) },
    { id: 'strength.top', label: 'Better team wins, largest gaps %', value: top, band: STRENGTH_BANDS.top, pass: inBand(top, STRENGTH_BANDS.top) },
    { id: 'strength.upsetsTop', label: 'Upsets, largest gaps %', value: 100 - top, band: STRENGTH_BANDS.upsetsTop, pass: inBand(100 - top, STRENGTH_BANDS.upsetsTop) },
    { id: 'strength.rising', label: 'Win rate rises with the gap (1 = yes)', value: low < mid && mid < top ? 1 : 0, band: [1, 1], pass: low < mid && mid < top },
  ];
  return { rows, table };
}

export type Condition = 'dome' | 'open fair' | 'rain' | 'snow' | 'wind 15+';
export function conditionOf(m: GameMeasure): Condition {
  if (m.weather.roof === 'dome') return 'dome';
  if (m.weather.sky === 'snow') return 'snow';
  if (m.weather.sky === 'rain') return 'rain';
  return m.weather.windMph >= 15 ? 'wind 15+' : 'open fair';
}
export function conditionSplits(ms: readonly GameMeasure[]): Record<Condition, { games: number; points: number; ypa: number; fgPct: number }> {
  const out = {} as Record<Condition, { games: number; points: number; ypa: number; fgPct: number }>;
  for (const c of ['dome', 'open fair', 'rain', 'snow', 'wind 15+'] as Condition[]) {
    const g = ms.filter(m => conditionOf(m) === c), s = summarize(g);
    out[c] = { games: g.length, points: s.perTeam.points, ypa: s.perTeam.ypa, fgPct: s.perTeam.fgPct };
  }
  return out;
}

/** Every graded row of a run: targets, distributions, season leaders and the strength-gap checks. */
export function gradeRun(r: CalResult): GradeRow[] {
  const s = summarize(r.measures);
  return [...grade(s), ...foulRows(s.diagnostics as { penaltiesByFoul: Record<string, number>; acceptanceShare: number }), ...leaderRows(r.units), ...strengthRows(r.units).rows];
}

const f = (v: number, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '–');
const table = (rows: GradeRow[], nfl?: (id: string) => string) =>
  ['| Measure | Value | Band | NFL 2025 | |', '|---|---|---|---|---|',
    ...rows.map(r => `| ${r.label} | ${f(r.value, 2)} | ${r.band[0]}–${r.band[1]} | ${nfl?.(r.id) ?? ''} | ${r.pass ? 'PASS' : '**FAIL**'} |`)].join('\n');

export interface ReportMeta { title: string; commit: string; wallSeconds: number; extra?: string }
export function formatReport(r: CalResult, meta: ReportMeta): string {
  const s = summarize(r.measures), graded = grade(s), nflOf = new Map([...TARGETS, ...DISTRIBUTIONS, ...LEADERS.map(t => ({ ...t, id: `leader.${t.id}` }))].map(t => [t.id, String(t.nfl.y2025)]));
  const nfl = (id: string) => nflOf.get(id) ?? '';
  const st = strengthRows(r.units), cond = conditionSplits(r.measures), leaders = leaderRows(r.units);
  const all = [...graded, ...leaders, ...st.rows], passed = all.filter(x => x.pass).length;
  const fouls = Object.entries(s.diagnostics.penaltiesByFoul as Record<string, number>).sort((a, b) => b[1] - a[1]);
  const foulNames = [...new Set([...Object.keys(NFL_FOULS_PER_TEAM), ...fouls.map(([k]) => k)])];
  const diag = Object.entries(s.diagnostics).filter(([, v]) => typeof v === 'number').map(([k, v]) => `- ${k}: ${f(v as number, 2)}`);
  const nested = (k: string) => Object.entries(s.diagnostics[k] as Record<string, number>).map(([a, b]) => `${a} ${f(b, 2)}`).join(' · ');
  return [
    `# Calibration report — ${meta.title}`, '',
    `Engine ${ENGINE_VERSION}, commit ${meta.commit}. ${r.measures.length} games in ${r.units.length} season(s) of 32-team leagues (league seeds ${r.units.map(u => u.leagueSeed).join(', ')}). Wall time ${f(meta.wallSeconds / 60, 1)} min.`,
    `**${passed} of ${all.length} checks pass.**`, '',
    '## Targets (per team per game)', table(graded.filter(g => TARGETS.some(t => t.id === g.id)), nfl), '',
    '## Distributions', table(graded.filter(g => DISTRIBUTIONS.some(t => t.id === g.id)), nfl), '',
    '## Season leaders (mean over complete seasons)', table(leaders, nfl), '', ...leaderDetail(r.units), '',
    '## Team strength', table(st.rows), '',
    '| Gap tercile | Gap (overall points) | Games | Better team wins % |', '|---|---|---|---|',
    ...st.table.map(t => `| ${t.tercile} | ${t.gap} | ${t.games} | ${f(t.betterWins)} |`), '',
    '## Conditions', '| Condition | Games | Points/team | YPA | FG % |', '|---|---|---|---|---|',
    ...Object.entries(cond).map(([k, v]) => `| ${k} | ${v.games} | ${f(v.points)} | ${f(v.ypa, 2)} | ${f(v.fgPct)} |`), '',
    `## Penalties per team (accepted, sim) vs NFL 2025 (all flags); sim accepts ${f(s.diagnostics.acceptanceShare as number)}% of flags`, '| Foul | Sim accepted | Sim flagged | NFL |', '|---|---|---|---|',
    ...foulNames.map(k => `| ${k} | ${f((s.diagnostics.penaltiesByFoul as Record<string, number>)[k] ?? 0, 2)} | ${f((s.diagnostics.flagsByFoul as Record<string, number>)[k] ?? 0, 2)} | ${NFL_FOULS_PER_TEAM[k]?.toFixed(2) ?? '–'} |`), '',
    '## Diagnostics', ...diag, `- 4th-down tries by distance per team: ${nested('fourthByDistance')}`, `- FG % by distance: ${nested('fgByBand')}`,
    `- 3rd/4th-down conversion % by distance: ${nested('conversionByDistance')}`, `- 4th-down choices per team (distance|zone|choice): ${nested('fourthChoices')}`, `- Tempo share %: ${nested('tempoShare')}`, '',
    '## Speed (simulation seconds per game, single thread inside a worker)', `p50 ${f(r.timing.p50, 2)} · p95 ${f(r.timing.p95, 2)} · max ${f(r.timing.max, 2)} over ${r.timing.games} games`,
    ...(meta.extra ? ['', meta.extra] : []), '',
  ].join('\n');
}
