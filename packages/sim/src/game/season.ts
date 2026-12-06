import type { Coach, League, Team } from '@fgm/people';
import { weeklyPlaybookUpdate, type PlaybookChange } from '../books/changes.js';
import { buildGamePlan, type GamePlan } from '../books/gameplan.js';
import { generatePlaybook, type Playbook } from '../books/playbook.js';
import { reportFromCoach, type OpponentReport, type UsageSummary } from '../books/opponent.js';
import { LIBRARY } from '../playbook/library/index.js';
import type { Library, Personnel } from '../playbook/schema.js';
import { simulateGame, type GameRecord } from './game.js';
import type { Injury } from './injury.js';

/** A test schedule by the circle method: every team once a week, no rematch within n − 1 weeks (real scheduling is project 2). */
/** The week's matchups by the circle method (no repeat within n − 1 weeks), unordered. */
function matchups(teamIds: string[], week: number): [string, string][] {
  const n = teamIds.length, fixed = teamIds[0], ring = teamIds.slice(1), r = (week - 1) % (n - 1);
  const rot = [...ring.slice(r), ...ring.slice(0, r)], out: [string, string][] = [[fixed, rot[0]]];
  for (let k = 1; k < n / 2; k++) out.push([rot[k], rot[n - 1 - k]]);
  return out;
}
/**
 * The week's games, home team first. Hosts are settled week by week from week 1: never a third straight game at home or away
 * if it can be helped, then the team with fewer home games hosts, then the one that was away last week (8 or 9 of 17 at home).
 */
export function pairings(teamIds: string[], week: number): [home: string, away: string][] {
  const homes = new Map<string, number>(), streak = new Map<string, number>();   // streak: +k = k straight at home, −k away
  let out: [string, string][] = [];
  for (let w = 1; w <= week; w++) {
    out = matchups(teamIds, w).map(([a, b], k) => {
      const ha = homes.get(a) ?? 0, hb = homes.get(b) ?? 0, sa = streak.get(a) ?? 0, sb = streak.get(b) ?? 0;
      const score = (h: number, s: number, o: number, so: number) => (s >= 2 ? -100 : 0) + (so <= -2 ? -100 : 0) - 10 * (h - o) - s;
      const aHosts = score(ha, sa, hb, sb) !== score(hb, sb, ha, sa) ? score(ha, sa, hb, sb) > score(hb, sb, ha, sa) : (w + k) % 2 === 0;
      return aHosts ? [a, b] : [b, a];
    });
    for (const [h, a] of out) {
      homes.set(h, (homes.get(h) ?? 0) + 1);
      streak.set(h, Math.max(0, streak.get(h) ?? 0) + 1); streak.set(a, Math.min(0, streak.get(a) ?? 0) - 1);
    }
  }
  return out;
}

/** What the film shows: an opponent's tendencies from its season's calls, blended with the coach-based prior until there is enough of it. */
export function reportFromUsage(usage: UsageSummary, lib: Library, prior: OpponentReport): OpponentReport {
  const off = lib.offense.filter(p => usage[p.id]), def = lib.defense.filter(d => usage[d.id]);
  const calls = (id: string) => usage[id]?.calls ?? 0;
  const no = off.reduce((a, p) => a + calls(p.id), 0), nd = def.reduce((a, d) => a + calls(d.id), 0);
  const share = (xs: { id: string }[], n: number, f: (x: never) => boolean) => (n ? xs.filter(x => f(x as never)).reduce((a, x) => a + calls(x.id), 0) / n : 0);
  const wo = no / (no + 30), wd = nd / (nd + 30), mix = (a: number, b: number, w: number) => a * (1 - w) + b * w;
  const personnel: Partial<Record<Personnel, number>> = {};
  for (const p of off) if (p.personnel) personnel[p.personnel] = (personnel[p.personnel] ?? 0) + calls(p.id) / Math.max(1, no);
  const keys = new Set([...Object.keys(prior.offense.personnel), ...Object.keys(personnel)]) as Set<Personnel>;
  return {
    offense: {
      passRate: mix(prior.offense.passRate, share(off, no, (p: { kind: string }) => p.kind === 'pass'), wo),
      deepRate: mix(prior.offense.deepRate, share(off, no, (p: { family?: string }) => p.family === 'vertical'), wo),
      screenRate: mix(prior.offense.screenRate, share(off, no, (p: { family?: string }) => p.family === 'screen'), wo),
      personnel: Object.fromEntries([...keys].map(k => [k, mix(prior.offense.personnel[k] ?? 0, personnel[k] ?? 0, wo)])),
    },
    defense: {
      blitzRate: mix(prior.defense.blitzRate, share(def, nd, (d: { family: string }) => d.family === 'pressure'), wd),
      manRate: mix(prior.defense.manRate, share(def, nd, (d: { tags: string[] }) => d.tags.includes('man')), wd),
      lightBoxRate: mix(prior.defense.lightBoxRate, share(def, nd, (d: { frontId: string }) => /nickel|dime/.test(d.frontId)), wd),
    },
  };
}

export interface SeasonRecord { teamId: string; w: number; l: number; t: number; pf: number; pa: number }
export interface SeasonResult { records: SeasonRecord[]; changes: PlaybookChange[]; plans: Record<string, GamePlan[]>;
  /** Every injury, with the player's team and the week (preseason weeks are 0, −1, …). */
  injuries: (Injury & { teamId: string; week: number })[] }

/**
 * Run a league week by week: each team builds its game plans against the week's opponent (game-planned from its coordinators in week 1,
 * then from its calls so far), plays, folds the game's usage into its season totals, and updates its books (spec §11).
 * Yields to the event loop between games. `plans` holds each team's offensive game plan for every week. Injuries carry week to week
 * (out N weeks misses the next N games); `preseasonWeeks` are played first (fewer injuries, August weather), out of the standings.
 */
export async function runSeason(i: { league: League; weeks: number; seed: number; onGame?: (g: GameRecord, week: number) => void; lib?: Library; preseasonWeeks?: number }): Promise<SeasonResult> {
  const lib = i.lib ?? LIBRARY, L = i.league, ids = L.teams.map(t => t.id), team = (id: string) => L.teams.find(t => t.id === id)!;
  const coach = (t: Team, r: 'OC' | 'DC') => L.coaches.find(c => c.id === t.coachIds[r])! as Coach;
  const books = new Map<string, { offense: Playbook; defense: Playbook }>(L.teams.map(t => [t.id, { offense: generatePlaybook(coach(t, 'OC'), 'offense', lib), defense: generatePlaybook(coach(t, 'DC'), 'defense', lib) }]));
  const totals = new Map<string, UsageSummary>(ids.map(id => [id, {}]));
  const last = new Map<string, { offense: GamePlan; defense: GamePlan }>();
  const records = new Map<string, SeasonRecord>(ids.map(id => [id, { teamId: id, w: 0, l: 0, t: 0, pf: 0, pa: 0 }]));
  const plans: Record<string, GamePlan[]> = Object.fromEntries(ids.map(id => [id, []]));
  const changes: PlaybookChange[] = [];
  const injuries: SeasonResult['injuries'] = [], weeksLeft = new Map<string, number>();
  const out = () => [...weeksLeft].filter(([, n]) => n > 0).map(([id]) => id);
  /** After a week: everyone already out heals a week, then this week's injuries are added (so out N weeks misses the next N games). */
  const heal = (week: number, games: GameRecord[], teams: [string, string][]) => {
    for (const [id, n] of weeksLeft) weeksLeft.set(id, n - 1);
    games.forEach((g, k) => { for (const x of g.injuries) {
      injuries.push({ ...x, teamId: teams[k][x.side === 'home' ? 0 : 1], week });
      if (x.severity.kind === 'weeks' || x.severity.kind === 'season') weeksLeft.set(x.playerId, x.severity.kind === 'weeks' ? x.severity.weeks : 99);
    } });
  };
  const pre = i.preseasonWeeks ?? 0;
  for (let p = 1; p <= pre; p++) {
    const week = p - pre, games: GameRecord[] = [], teams = pairings(ids, ids.length - p);   // other pairings than the opening weeks
    for (const [k, [h, a]] of teams.entries()) {
      const g = simulateGame({ league: L, homeId: h, awayId: a, seed: i.seed * 100003 + (60 + p) * 101 + k, preseason: true, unavailable: out() });
      i.onGame?.(g, week); games.push(g);
      await new Promise<void>(r => setImmediate(r));
    }
    heal(week, games, teams);
  }

  const reportOf = (opp: Team, week: number) => { const prior = reportFromCoach(coach(opp, 'OC'), coach(opp, 'DC')); return week === 1 ? prior : reportFromUsage(totals.get(opp.id)!, lib, prior); };
  const planFor = (t: Team, opp: Team, week: number) => {
    const b = books.get(t.id)!, sc = reportOf(opp, week), prev = last.get(t.id) ?? null, usage = totals.get(t.id)!;
    const mk = (side: 'offense' | 'defense') => buildGamePlan({ book: b[side], coach: coach(t, side === 'offense' ? 'OC' : 'DC'), team: t, opponent: sc, opponentId: opp.id, previous: prev?.[side] ?? null, usage, week, lib });
    const p = { offense: mk('offense'), defense: mk('defense') };
    last.set(t.id, p); plans[t.id].push(p.offense);
    return p;
  };
  const fold = (id: string, u: UsageSummary) => { const tot = totals.get(id)!; for (const [k, v] of Object.entries(u)) { const x = tot[k] ?? { calls: 0, successes: 0 }; tot[k] = { calls: x.calls + v.calls, successes: x.successes + v.successes }; } };

  for (let week = 1; week <= i.weeks; week++) {
    const teams = pairings(ids, week), games: GameRecord[] = [], unavailable = out();
    for (const [k, [h, a]] of teams.entries()) {
      const H = team(h), A = team(a);
      const g = simulateGame({ unavailable, league: L, homeId: h, awayId: a, seed: i.seed * 100003 + week * 101 + k, plans: { home: planFor(H, A, week), away: planFor(A, H, week) }, reports: { home: reportOf(A, week), away: reportOf(H, week) }, week });
      i.onGame?.(g, week); games.push(g);
      const rh = records.get(h)!, ra = records.get(a)!, f = g.final;
      rh.pf += f.home; rh.pa += f.away; ra.pf += f.away; ra.pa += f.home;
      if (f.home > f.away) { rh.w++; ra.l++; } else if (f.away > f.home) { ra.w++; rh.l++; } else { rh.t++; ra.t++; }
      fold(h, g.usage.home); fold(a, g.usage.away);
      await new Promise<void>(r => setImmediate(r));
    }
    heal(week, games, teams);
    for (const t of L.teams) for (const side of ['offense', 'defense'] as const) {
      const b = books.get(t.id)!, u = weeklyPlaybookUpdate({ book: b[side], coach: coach(t, side === 'offense' ? 'OC' : 'DC'), team: t, usage: totals.get(t.id)!, lib, season: 1, week });
      b[side] = u.book; if (u.change) changes.push(u.change);
    }
  }
  return { records: [...records.values()], changes, plans, injuries };
}
