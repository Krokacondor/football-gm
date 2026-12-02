import { createRng } from '@fgm/core';
import { generateCoachPool, type Coach, type CoachRole } from './coach.js';
import { buildDepthChart, buildRoster, generateTeams, type Team } from './team.js';

export interface League { seed: number; version: 1; teams: Team[]; coaches: Coach[] }

export function generateLeague(seed: number, teamCount: 16 | 32): League {
  const rng = createRng(seed);
  const identities = generateTeams(rng.fork('teams'), teamCount);
  const pool = generateCoachPool(rng.fork('coaches'), identities.map(t => t.id));
  const teams: Team[] = identities.map(identity => {
    const staff = pool.employed.filter(c => c.teamId === identity.id);
    const coachIds = Object.fromEntries(staff.map(c => [c.role, c.id])) as Record<CoachRole, string>;
    const oc = staff.find(c => c.role === 'OC')!, dc = staff.find(c => c.role === 'DC')!;
    const players = buildRoster(rng.fork(`players:${identity.id}`), identity.id, dc.defensiveFront, oc.preferences);
    return { ...identity, players, coachIds, depth: buildDepthChart(players, dc.defensiveFront) };
  });
  return { seed, version: 1, teams, coaches: [...pool.employed, ...pool.unemployed] };
}
