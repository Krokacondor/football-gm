import type { Position } from '@fgm/core';
import { generateLeague } from '@fgm/people';
import type { GameMeasure, TeamGameLine } from '@fgm/sim';
import type { CalResult } from './runner.js';
import { isTweaked, SENSITIVITY_SPECS, traitAssignments, traitReceivers } from './tweaks.js';

type Part = { num: number; den: number };
interface SensitivityMeasure { pick: 'own' | 'opponent'; expect: 'up' | 'down'; value: (l: TeamGameLine) => Part }
const rate = (num: (l: TeamGameLine) => number, den: (l: TeamGameLine) => number) => (l: TeamGameLine): Part => ({ num: num(l), den: den(l) });
const perGame = (f: (l: TeamGameLine) => number) => rate(f, () => 1);
export const SENSITIVITY_MEASURES: Record<string, SensitivityMeasure> = {
  'ol-passblock': { pick: 'own', expect: 'down', value: perGame(l => l.sacks) },
  'dl-passrush': { pick: 'opponent', expect: 'up', value: perGame(l => l.sacks) },
  'qb-accuracy': { pick: 'own', expect: 'up', value: rate(l => l.completions, l => l.attempts) },
  'ol-runblock': { pick: 'own', expect: 'up', value: rate(l => l.rushYards, l => l.carries) },
  'rb-running': { pick: 'own', expect: 'up', value: rate(l => l.rushYards, l => l.carries) },
  'db-coverage': { pick: 'opponent', expect: 'down', value: rate(l => l.passYards, l => l.attempts) },
  'wr-hands': { pick: 'own', expect: 'up', value: rate(l => l.completions, l => l.attempts) },
  'def-tackling': { pick: 'opponent', expect: 'down', value: rate(l => l.rushYards, l => l.carries) },
  'k-kicking': { pick: 'own', expect: 'up', value: rate(l => l.fgm, l => l.fga) },
};

export interface SensitivityRow { id: string; label: string; base: number; boosted: number; se: number; relChange: number; pass: boolean }
/** Lines of the tweaked side, paired game by game (same unit, game index and side) across the two runs. */
function pairs(base: CalResult, tw: CalResult, pick: 'own' | 'opponent'): [TeamGameLine, TeamGameLine][] {
  const out: [TeamGameLine, TeamGameLine][] = [];
  base.units.forEach((u, ui) => u.measures.forEach((m, gi) => m.lines.forEach((l, li) => {
    if (isTweaked(pick === 'own' ? l.teamId : l.opponentId)) out.push([l, tw.units[ui].measures[gi].lines[li]]);
  })));
  return out;
}
/**
 * A +10 rating should move its own area the right way, clearly (at least 2 standard errors) but not absurdly (at most 50%).
 * The standard error comes from the paired per-team-game differences.
 */
export function sensitivityRow(id: string, base: CalResult, tw: CalResult): SensitivityRow {
  const m = SENSITIVITY_MEASURES[id], spec = SENSITIVITY_SPECS.find(s => s.id === id)!, ps = pairs(base, tw, m.pick);
  const agg = (k: 0 | 1) => { const parts = ps.map(p => m.value(p[k])), d = parts.reduce((a, x) => a + x.den, 0); return d > 0 ? parts.reduce((a, x) => a + x.num, 0) / d : NaN; };
  const b = agg(0), t = agg(1);
  const diffs = ps.map(([x, y]) => { const a = m.value(x), c = m.value(y); return a.den > 0 && c.den > 0 ? c.num / c.den - a.num / a.den : NaN; }).filter(Number.isFinite);
  const mean = diffs.reduce((a, x) => a + x, 0) / Math.max(1, diffs.length), sd = Math.sqrt(diffs.reduce((a, x) => a + (x - mean) ** 2, 0) / Math.max(1, diffs.length - 1));
  const se = sd / Math.sqrt(Math.max(1, diffs.length)), delta = t - b, rel = b !== 0 ? delta / b : 0;
  const right = m.expect === 'up' ? delta > 0 : delta < 0;
  return { id, label: spec.label, base: b, boosted: t, se, relChange: rel, pass: right && Math.abs(delta) >= 2 * se && Math.abs(rel) <= 0.5 };
}

/**
 * Review Focus (plan E): with every QB1 of the tweaked teams out, their offense still runs — completion % falls by 2–10 points
 * and they still score at least 13 points per game.
 */
export interface BackupQbCheck { compBase: number; compBackup: number; drop: number; points: number; pass: boolean }
export function backupQbCheck(base: CalResult, tw: CalResult): BackupQbCheck {
  const ps = pairs(base, tw, 'own'), sum = (k: 0 | 1, f: (l: TeamGameLine) => number) => ps.reduce((a, p) => a + f(p[k]), 0);
  const compBase = (100 * sum(0, l => l.completions)) / Math.max(1, sum(0, l => l.attempts)), compBackup = (100 * sum(1, l => l.completions)) / Math.max(1, sum(1, l => l.attempts));
  const drop = compBase - compBackup, points = sum(1, l => l.points) / Math.max(1, ps.length);
  return { compBase, compBackup, drop, points, pass: drop >= 2 && drop <= 10 && points >= 13 };
}

/** Production of a starter by position: what a trait on him should move by no more than about 10% (spec §13). */
export type ProductionClass = 'QB' | 'RB' | 'WR/TE' | 'front' | 'DB' | 'OL' | 'K' | 'P';
export const classOf = (p: Position): ProductionClass => (p === 'QB' ? 'QB' : p === 'RB' || p === 'FB' ? 'RB' : p === 'WR' || p === 'TE' ? 'WR/TE'
  : p === 'EDGE' || p === 'IDL' || p === 'LB' ? 'front' : p === 'CB' || p === 'S' ? 'DB' : p === 'K' ? 'K' : p === 'P' ? 'P' : 'OL');
export interface TraitRow { traitId: string; cls: ProductionClass; receivers: number; base: number; withTrait: number; change: number; pass: boolean }

/**
 * Trait checks from the trait-rotation run against the plain run of the same units: for each trait and production class with
 * at least 3 receivers, the receivers' production (players' own lines; team lines for OL, K and P) with and without the trait.
 */
export function traitRows(base: CalResult, tw: CalResult, teams: 16 | 32 = 32): TraitRow[] {
  const acc = new Map<string, { b: number; t: number; bd: number; td: number; n: number }>();
  const add = (key: string, b: number, t: number, bd = 1, td = 1) => { const a = acc.get(key) ?? { b: 0, t: 0, bd: 0, td: 0, n: 0 }; a.b += b; a.t += t; a.bd += bd; a.td += td; acc.set(key, a); };
  base.units.forEach((u, ui) => {
    const L = generateLeague(u.leagueSeed, teams), assign = traitAssignments(L), receivers = new Map<string, { trait: string; cls: ProductionClass; teamId: string }>();
    for (const t of L.teams) { const id = assign.get(t.id); if (id) for (const p of traitReceivers(t, id)) receivers.set(p.id, { trait: id, cls: classOf(p.position), teamId: t.id }); }
    const counted = new Set<string>();
    for (const [pid, r] of receivers) { const k = `${r.trait}|${r.cls}`, a = acc.get(k) ?? { b: 0, t: 0, bd: 0, td: 0, n: 0 }; if (!counted.has(pid)) { a.n++; counted.add(pid); } acc.set(k, a); }
    const prod = (p: { passYards: number; rushYards: number; recYards: number; sacks: number; interceptions: number }, cls: ProductionClass) =>
      cls === 'QB' ? p.passYards : cls === 'RB' ? p.rushYards + p.recYards : cls === 'WR/TE' ? p.recYards : cls === 'front' ? p.sacks : p.interceptions;
    const players = (ms: GameMeasure[]) => ms.flatMap(m => m.players);
    for (const [which, ms] of [['b', u.measures], ['t', tw.units[ui].measures]] as const)
      for (const p of players(ms)) { const r = receivers.get(p.playerId); if (r && !['OL', 'K', 'P'].includes(r.cls)) add(`${r.trait}|${r.cls}`, which === 'b' ? prod(p, r.cls) : 0, which === 't' ? prod(p, r.cls) : 0); }
    // Team-level production for OL (sacks allowed, lower is better: compared by size of change), K (FG %) and P (net punt).
    const teamCls = new Map<string, { trait: string; classes: Set<ProductionClass> }>();
    for (const r of receivers.values()) if (['OL', 'K', 'P'].includes(r.cls)) { const e = teamCls.get(r.teamId) ?? { trait: r.trait, classes: new Set() }; e.classes.add(r.cls); teamCls.set(r.teamId, e); }
    for (const [which, ms] of [['b', u.measures], ['t', tw.units[ui].measures]] as const) for (const m of ms) for (const l of m.lines) {
      const e = teamCls.get(l.teamId); if (!e) continue;
      for (const cls of e.classes) {
        const [num, den] = cls === 'OL' ? [l.sacks, 1] : cls === 'K' ? [l.fgm, l.fga] : [l.puntNetSum, l.puntNets];
        if (which === 'b') add(`${e.trait}|${cls}`, num, 0, den, 0); else add(`${e.trait}|${cls}`, 0, num, 0, den);
      }
    }
  });
  return [...acc.entries()].filter(([, a]) => a.n >= 3).map(([k, a]) => {
    const [traitId, cls] = k.split('|') as [string, ProductionClass];
    const team = cls === 'OL' || cls === 'K' || cls === 'P', b = team ? a.b / Math.max(1, a.bd) : a.b, t = team ? a.t / Math.max(1, a.td) : a.t;
    const change = b !== 0 ? (t - b) / Math.abs(b) : 0;
    return { traitId, cls, receivers: a.n, base: b, withTrait: t, change, pass: Math.abs(change) <= 0.1 };
  }).sort((x, y) => Math.abs(y.change) - Math.abs(x.change));
}

const f = (v: number, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '–');
/** Run every sensitivity tweak on the base run's units and format the section. */
export async function sensitivitySection(base: CalResult, run: (tweak: string) => Promise<CalResult>): Promise<{ rows: SensitivityRow[]; text: string }> {
  const rows: SensitivityRow[] = [];
  for (const s of SENSITIVITY_SPECS) rows.push(sensitivityRow(s.id, base, await run(s.id)));
  return { rows, text: ['## Sensitivity (+10 to a rating; right direction by ≥ 2 SE, change ≤ 50%)', '| Check | Base | +10 | Change % | SE | |', '|---|---|---|---|---|---|',
    ...rows.map(r => `| ${r.label} | ${f(r.base, 3)} | ${f(r.boosted, 3)} | ${f(100 * r.relChange, 1)} | ${f(r.se, 3)} | ${r.pass ? 'PASS' : '**FAIL**'} |`)].join('\n') };
}
/** Run the trait rotation on the base run's units and format the section. */
export async function traitSection(base: CalResult, run: (tweak: string) => Promise<CalResult>, teams: 16 | 32 = 32): Promise<{ rows: TraitRow[]; text: string }> {
  const rows = traitRows(base, await run('trait-rotation'), teams);
  return { rows, text: ['## Traits (a starter’s production with and without the trait; |change| ≤ 10%)', '| Trait | Production | Receivers | Base | With trait | Change % | |', '|---|---|---|---|---|---|---|',
    ...rows.map(r => `| ${r.traitId} | ${r.cls} | ${r.receivers} | ${f(r.base, 1)} | ${f(r.withTrait, 1)} | ${f(100 * r.change, 1)} | ${r.pass ? 'PASS' : '**FAIL**'} |`)].join('\n') };
}
