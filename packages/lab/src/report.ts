import type { Position } from '@fgm/core';
import { COACH_AREAS, coachArea, overall, TRAITS_BY_ID, type Coach, type League, type Team } from '@fgm/people';

const ROLE_NAMES = { HC: 'Head coach', OC: 'Offensive coordinator', DC: 'Defensive coordinator', ST: 'Special teams coach' } as const;
const SLOT_POSITION: Record<string, Position> = {
  QB: 'QB', RB: 'RB', FB: 'FB', WR1: 'WR', WR2: 'WR', WR3: 'WR', TE1: 'TE', TE2: 'TE', LT: 'OT', LG: 'OG', C: 'C', RG: 'OG', RT: 'OT',
  LE: 'EDGE', DT1: 'IDL', DT2: 'IDL', RE: 'EDGE', WLB: 'LB', MLB: 'LB', SLB: 'LB', NT: 'IDL', LOLB: 'EDGE', LILB: 'LB', RILB: 'LB', ROLB: 'EDGE',
  CB1: 'CB', CB2: 'CB', NB: 'CB', FS: 'S', SS: 'S',
};
const name = (x: { firstName: string; lastName: string }) => `${x.firstName} ${x.lastName}`;
const strengths = (c: Coach) => COACH_AREAS.filter(a => coachArea(c, a) >= 80).map(a => `${a} ${coachArea(c, a)}`).join(', ') || 'none';

function coachLine(c: Coach): string {
  const lean = Math.round(c.preferences.passRate * 100);
  return `- ${ROLE_NAMES[c.role!]}: ${name(c)}, ${c.age}. Rated 80+: ${strengths(c)}. Pass ${lean}% / run ${100 - lean}%, ${c.defensiveFront} front.`;
}
function starters(team: Team, unit: Record<string, string[]>, front: string): string[] {
  return Object.entries(unit).map(([slot, ids]) => {
    const p = team.players.find(x => x.id === ids[0])!;
    const pos: Position = front === '3-4' && (slot === 'LE' || slot === 'RE') ? 'IDL' : SLOT_POSITION[slot] ?? p.position;
    const traits = p.traits.map(id => TRAITS_BY_ID.get(id)!.name).join(', ');
    return `  ${slot.padEnd(4)} ${name(p).padEnd(26)} ${p.position.padEnd(4)} ${String(overall(p.ratings, pos)).padStart(2)}${traits ? `  (${traits})` : ''}`;
  });
}

export function formatLeagueReport(league: League): string {
  const lines: string[] = [`# League report: seed ${league.seed}, ${league.teams.length} teams`, ''];
  for (const t of league.teams) {
    const staff = (['HC', 'OC', 'DC', 'ST'] as const).map(r => league.coaches.find(c => c.id === t.coachIds[r])!);
    const front = staff[2].defensiveFront;
    lines.push(`## ${t.city} ${t.nickname} (${t.abbreviation})`, `Colors ${t.colors.primary} / ${t.colors.secondary}`, '', ...staff.map(coachLine), '',
      'Offense', ...starters(t, t.depth.offense, front), 'Defense', ...starters(t, t.depth.defense, front), '');
  }
  const free = league.coaches.filter(c => c.role === null);
  lines.push(`### Coach pool: ${free.length} unemployed coaches`);
  for (const area of COACH_AREAS) {
    const best = free.filter(c => coachArea(c, area) >= 80).map(c => `${name(c)} ${coachArea(c, area)}`);
    lines.push(`- ${area}: ${best.join('; ')}`);
  }
  return lines.join('\n');
}
