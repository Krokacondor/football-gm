import { createRng } from '@fgm/core';
import { generateCoachPool, type Coach, type CoachRole } from './coach.js';
import { clampRating } from './overall.js';
import { buildDepthChart, buildRoster, defaultHome, generateTeams, type Team } from './team.js';

export interface League { seed: number; version: 1; teams: Team[]; coaches: Coach[] }

export function generateLeague(seed: number, teamCount: 16 | 32): League {
  const rng = createRng(seed);
  const identities = generateTeams(rng.fork('teams'), teamCount);
  const pool = generateCoachPool(rng.fork('coaches'), identities.map(t => t.id));
  // Home sites and fan support draw from their own stream, so adding them moved no existing draw.
  const homes = rng.fork('homes');
  const teams: Team[] = identities.map(identity => {
    const staff = pool.employed.filter(c => c.teamId === identity.id);
    const coachIds = Object.fromEntries(staff.map(c => [c.role, c.id])) as Record<CoachRole, string>;
    const oc = staff.find(c => c.role === 'OC')!, dc = staff.find(c => c.role === 'DC')!;
    const players = buildRoster(rng.fork(`players:${identity.id}`), identity.id, dc.defensiveFront, oc.preferences);
    const home = defaultHome(homes, identity.city), fanSupport = clampRating(homes.normal(60, 15));
    return { ...identity, players, coachIds, depth: buildDepthChart(players, dc.defensiveFront), home, fanSupport };
  });
  return { seed, version: 1, teams, coaches: [...pool.employed, ...pool.unemployed] };
}
