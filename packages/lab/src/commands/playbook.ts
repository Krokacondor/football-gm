import type { League, Team } from '@fgm/people';
import { buildGamePlan, frontOf, generatePlaybook, LIBRARY, OFF_SITUATIONS, DEF_SITUATIONS, reportFromCoach, type OffensePlay, type DefenseCall, type Playbook } from '@fgm/sim';

const pct = (x: number) => `${Math.round(x * 100)}%`;
const coachOf = (L: League, t: Team, r: 'OC' | 'DC') => L.coaches.find(c => c.id === t.coachIds[r])!;
const offById = new Map(LIBRARY.offense.map(p => [p.id, p])), defById = new Map(LIBRARY.defense.map(d => [d.id, d]));
const formOf = (p: OffensePlay) => LIBRARY.formations.find(f => f.id === p.formationId)!;
const share = <T>(xs: T[], f: (x: T) => boolean) => xs.filter(f).length / Math.max(1, xs.length);
const tally = <T>(xs: T[], key: (x: T) => string) => { const m = new Map<string, number>(); for (const x of xs) m.set(key(x), (m.get(key(x)) ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])); };
const jaccard = (a: string[], b: string[]) => { const s = new Set(a), inter = b.filter(x => s.has(x)).length; return inter / (s.size + b.length - inter); };

function offenseLines(ids: string[]): string[] {
  const ps = ids.map(id => offById.get(id)!);
  const out = [
    `  run ${pct(share(ps, p => p.kind === 'run'))}, pass ${pct(share(ps, p => p.kind === 'pass'))} (screens ${pct(share(ps, p => p.family === 'screen'))}, play-action ${pct(share(ps, p => p.family === 'playAction'))})`,
    `  personnel: ${tally(ps, p => p.personnel ?? '?').map(([k, n]) => `${k} ${pct(n / ps.length)}`).join(', ')}`,
    `  backfield: ${tally(ps, p => formOf(p).backfield).map(([k, n]) => `${k} ${pct(n / ps.length)}`).join(', ')}`,
    `  most-carried concepts: ${tally(ps, p => p.name.split(', ').slice(1).join(', ')).slice(0, 8).map(([k, n]) => `${k} (${n})`).join(', ')}`,
    `  situations: ${OFF_SITUATIONS.map(s => `${s} ${ps.filter(p => p.fits?.includes(s)).length}`).join(', ')}`,
  ];
  return out;
}
function defenseLines(ids: string[]): string[] {
  const ds = ids.map(id => defById.get(id)!);
  return [
    `  fronts: ${tally(ds, d => frontOf(LIBRARY, d).group).map(([k, n]) => `${k} ${pct(n / ds.length)}`).join(', ')}; pressure ${pct(share(ds, (d: DefenseCall) => d.family === 'pressure'))}, man ${pct(share(ds, d => d.tags.includes('man')))}`,
    `  situations: ${DEF_SITUATIONS.map(s => `${s} ${ds.filter(d => d.fits?.includes(s)).length}`).join(', ')}`,
  ];
}

/** One team's offensive and defensive books, and this week's game plans against an opponent. No scheme labels: numbers only. */
export function playbookReport(league: League, teamId: string, vsId?: string): string {
  const t = league.teams.find(x => x.id === teamId)!, opp = league.teams.find(x => x.id === (vsId ?? league.teams.find(y => y.id !== teamId)!.id))!;
  const sc = reportFromCoach(coachOf(league, opp, 'OC'), coachOf(league, opp, 'DC'));
  const out: string[] = [`${t.city} ${t.nickname} vs ${opp.city} ${opp.nickname}`];
  for (const [side, role] of [['offense', 'OC'], ['defense', 'DC']] as const) {
    const coach = coachOf(league, t, role), book = generatePlaybook(coach, side, LIBRARY);
    const plan = buildGamePlan({ book, coach, team: t, opponent: sc, opponentId: opp.id, previous: null, usage: {}, week: 1, lib: LIBRARY });
    const lines = side === 'offense' ? offenseLines : defenseLines;
    out.push('', `${side === 'offense' ? 'Offense' : 'Defense'} (${coach.firstName} ${coach.lastName})`, `Playbook: ${book.playIds.length} plays`, ...lines(book.playIds),
      `Game plan: ${plan.playIds.length} plays`, ...lines(plan.playIds), ...plan.notes.map(n => `  Note: ${n}`));
  }
  return out.join('\n');
}

/** Every offensive coordinator's book side by side, with how close it is to the nearest other book. */
export function compareReport(league: League) {
  const books: Playbook[] = league.teams.map(t => generatePlaybook(coachOf(league, t, 'OC'), 'offense', LIBRARY));
  const rows = league.teams.map((t, i) => {
    const ps = books[i].playIds.map(id => offById.get(id)!), oc = coachOf(league, t, 'OC');
    return { team: t.abbreviation, oc: `${oc.firstName} ${oc.lastName}`, size: ps.length, pass: share(ps, p => p.kind === 'pass'), pa: share(ps, p => p.family === 'playAction'),
      screen: share(ps, p => p.family === 'screen'), gun: share(ps, p => formOf(p).backfield !== 'under'), p11: share(ps, p => p.personnel === '11'), p12: share(ps, p => p.personnel === '12'),
      p21: share(ps, p => p.personnel === '21'), nearest: Math.max(...books.map((b, j) => (j === i ? 0 : jaccard(books[i].playIds, b.playIds)))) };
  });
  const head = `${'team'.padEnd(5)}${'coordinator'.padEnd(24)}${'size'.padStart(5)}${'pass'.padStart(6)}${'PA'.padStart(5)}${'scrn'.padStart(6)}${'gun'.padStart(5)}${'11'.padStart(5)}${'12'.padStart(5)}${'21'.padStart(5)}${'nearest'.padStart(9)}`;
  const text = [head, ...rows.map(r => `${r.team.padEnd(5)}${r.oc.slice(0, 23).padEnd(24)}${String(r.size).padStart(5)}${pct(r.pass).padStart(6)}${pct(r.pa).padStart(5)}${pct(r.screen).padStart(6)}${pct(r.gun).padStart(5)}${pct(r.p11).padStart(5)}${pct(r.p12).padStart(5)}${pct(r.p21).padStart(5)}${r.nearest.toFixed(2).padStart(9)}`)].join('\n');
  return { rows, text };
}

export function playbookCommand(league: League, flag: (n: string) => string | undefined): void {
  const byAbbr = (a?: string) => league.teams.find(t => t.abbreviation === a?.toUpperCase());
  const t = byAbbr(flag('team')) ?? league.teams[0], vs = byAbbr(flag('vs'));
  console.log(playbookReport(league, t.id, vs?.id));
}
