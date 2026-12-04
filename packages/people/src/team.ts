import { type Position, type Rng } from '@fgm/core';
import type { CoachPreferences, CoachRole } from './coach.js';
import { CITIES, NICKNAMES } from './data/teams.js';
import { LOCATIONS } from './data/locations.js';
import type { ClimateId } from './data/climates.js';
import { overall } from './overall.js';
import { generatePlayer, personName, type Player } from './player.js';

export interface TeamColors { primary: string; secondary: string; text: string; secondaryText: string }
type OffenseSlot = 'QB' | 'RB' | 'FB' | 'WR1' | 'WR2' | 'WR3' | 'TE1' | 'TE2' | 'LT' | 'LG' | 'C' | 'RG' | 'RT';
type SpecialSlot = 'K' | 'P' | 'LS' | 'KR' | 'PR' | 'H';
export interface DepthChart {
  offense: Record<OffenseSlot, string[]>;
  /** 4-3: LE,DT1,DT2,RE,WLB,MLB,SLB,CB1,CB2,NB,FS,SS. 3-4: LE,NT,RE,LOLB,LILB,RILB,ROLB,CB1,CB2,NB,FS,SS. */
  defense: Record<string, string[]>;
  special: Record<SpecialSlot, string[]>;
}
export interface Team {
  id: string; city: string; nickname: string; abbreviation: string; colors: TeamColors;
  players: Player[]; coachIds: Record<CoachRole, string>; depth: DepthChart;
  /** Where the team plays: any city in the world, with its climate and whether the stadium has a roof. Editable (setHome). */
  home: HomeSite;
  /** How many dedicated fans fill the stadium, 1..99: sets how loud the home crowd gets. */
  fanSupport: number;
}
export interface HomeSite { city: string; state?: string; country: string; climate: ClimateId; hemisphere: 'N' | 'S'; dome: boolean }

const DOME_LEANING: readonly ClimateId[] = ['coldContinental', 'hotDesert', 'humidSubtropical'];
/** A default home site for a catalog city: 60% of very cold, hot or humid places get a dome, 15% of the rest. */
export function defaultHome(rng: Rng, city: string): HomeSite {
  const l = LOCATIONS.find(x => x.city === city);
  if (!l) throw new Error(`no location for ${city}`);
  const dome = rng.chance(DOME_LEANING.includes(l.climate) ? 0.6 : 0.15);
  return { city: l.city, ...(l.state ? { state: l.state } : {}), country: l.country, climate: l.climate, hemisphere: l.hemisphere, dome };
}
/** Countries that lie mostly south of the equator, for hand-entered places the catalog doesn't know. */
const SOUTHERN = new Set(['Argentina', 'Australia', 'Bolivia', 'Botswana', 'Brazil', 'Chile', 'Fiji', 'Indonesia', 'Lesotho', 'Madagascar', 'Malawi',
  'Mozambique', 'Namibia', 'New Zealand', 'Papua New Guinea', 'Paraguay', 'Peru', 'Samoa', 'South Africa', 'Tanzania', 'Tonga', 'Uruguay', 'Zambia', 'Zimbabwe']);
/** Hemisphere for a place: the catalog entry, else any catalog place in the same country, else the southern-country list, else north. */
function hemisphereOf(city: string, country: string): 'N' | 'S' {
  const l = LOCATIONS.find(x => x.city === city && x.country === country) ?? LOCATIONS.find(x => x.country === country);
  return l?.hemisphere ?? (SOUTHERN.has(country) ? 'S' : 'N');
}
/**
 * Move or edit a team's home. Climate and hemisphere come from the catalog when the place is known; an unknown place needs a climate
 * (its hemisphere is inferred from the country unless given).
 * The dome choice is kept unless given.
 */
export function setHome(team: Team, site: Partial<HomeSite> & { city: string; country: string }): Team {
  const l = LOCATIONS.find(x => x.city === site.city && x.country === site.country);
  const climate = site.climate ?? l?.climate;
  if (!climate) throw new Error(`unknown place ${site.city}, ${site.country}: choose a climate type`);
  const state = site.state ?? l?.state;
  const home: HomeSite = { city: site.city, ...(state ? { state } : {}), country: site.country, climate, hemisphere: site.hemisphere ?? hemisphereOf(site.city, site.country), dome: site.dome ?? team.home.dome };
  return { ...team, city: site.city, home };
}
export type TeamIdentity = Pick<Team, 'id' | 'city' | 'nickname' | 'abbreviation' | 'colors'>;

// ---------- roster ----------
const TYPICAL: Record<Position, number> = { QB: 3, RB: 3, FB: 1, WR: 6, TE: 3, OT: 4, OG: 3, C: 2, EDGE: 5, IDL: 5, LB: 5, CB: 6, S: 4, K: 1, P: 1, LS: 1 };

function rosterShape(front: '4-3' | '3-4', prefs: CoachPreferences): Record<Position, number> {
  const shape = { ...TYPICAL };
  if (front === '3-4') { shape.EDGE += 1; shape.IDL -= 1; }
  if (prefs.passRate > 0.58) { shape.WR += 1; shape.FB -= 1; }
  return shape;
}
function starterCount(pos: Position, front: '4-3' | '3-4'): number {
  const n: Partial<Record<Position, number>> = { WR: 3, OT: 2, OG: 2, EDGE: 2, IDL: front === '3-4' ? 3 : 2, LB: front === '3-4' ? 2 : 3, CB: 3, S: 2 };
  return n[pos] ?? 1;
}

export function buildRoster(rng: Rng, teamId: string, front: '4-3' | '3-4', preferences: CoachPreferences): Player[] {
  const shape = rosterShape(front, preferences);
  const players: Player[] = [];
  const names = new Set<string>();
  for (const [pos, count] of Object.entries(shape) as [Position, number][]) {
    for (let i = 0; i < count; i++) {
      const talent = i < starterCount(pos, front) ? rng.normal(0.6, 0.8) : rng.normal(-0.4, 0.8);
      const p = generatePlayer(rng, `${teamId}-P${String(players.length + 1).padStart(2, '0')}`, { position: pos, talent });
      while (names.has(`${p.firstName} ${p.lastName}`)) { const n = personName(rng); p.firstName = n.firstName; p.lastName = n.lastName; p.gender = n.gender; }
      names.add(`${p.firstName} ${p.lastName}`);
      players.push(p);
    }
  }
  return players;
}

// ---------- depth chart ----------
const OFFENSE_SLOTS: [OffenseSlot, Position][] = [['QB', 'QB'], ['RB', 'RB'], ['FB', 'FB'], ['WR1', 'WR'], ['WR2', 'WR'], ['WR3', 'WR'], ['TE1', 'TE'], ['TE2', 'TE'],
  ['LT', 'OT'], ['LG', 'OG'], ['C', 'C'], ['RG', 'OG'], ['RT', 'OT']];
const DEFENSE_SLOTS: Record<'4-3' | '3-4', [string, Position][]> = {
  '4-3': [['LE', 'EDGE'], ['DT1', 'IDL'], ['DT2', 'IDL'], ['RE', 'EDGE'], ['WLB', 'LB'], ['MLB', 'LB'], ['SLB', 'LB'], ['CB1', 'CB'], ['CB2', 'CB'], ['NB', 'CB'], ['FS', 'S'], ['SS', 'S']],
  '3-4': [['LE', 'IDL'], ['NT', 'IDL'], ['RE', 'IDL'], ['LOLB', 'EDGE'], ['LILB', 'LB'], ['RILB', 'LB'], ['ROLB', 'EDGE'], ['CB1', 'CB'], ['CB2', 'CB'], ['NB', 'CB'], ['FS', 'S'], ['SS', 'S']],
};

function ranked(players: Player[], pos: Position): Player[] {
  // Natural position first, then players listing it as a secondary, then everyone else.
  const byRating = (xs: Player[]) => [...xs].sort((a, b) => overall(b.ratings, pos) - overall(a.ratings, pos) || a.id.localeCompare(b.id));
  const natural = players.filter(p => p.position === pos);
  const secondary = players.filter(p => p.position !== pos && p.secondary.includes(pos));
  const rest = players.filter(p => p.position !== pos && !p.secondary.includes(pos));
  return [...byRating(natural), ...byRating(secondary), ...(natural.length + secondary.length > 0 ? [] : byRating(rest))];
}
function fillUnit<S extends string>(players: Player[], slots: [S, Position][]): Record<S, string[]> {
  const used = new Set<string>();
  const out = {} as Record<S, string[]>;
  for (const [slot, pos] of slots) {
    const order = ranked(players, pos);
    const starter = order.find(p => !used.has(p.id)) ?? order[0];
    used.add(starter.id);
    out[slot] = [starter.id, ...order.filter(p => p.id !== starter.id && !used.has(p.id)).map(p => p.id)];
  }
  return Object.fromEntries(slots.map(([slot]) => [slot, out[slot]])) as Record<S, string[]>;
}

const reorder = <S extends string>(unit: Record<S, string[]>, order: S[]) => Object.fromEntries(order.map(s => [s, unit[s]])) as Record<S, string[]>;

export function buildDepthChart(players: Player[], front: '4-3' | '3-4'): DepthChart {
  const returners = players.filter(p => ['RB', 'WR', 'CB'].includes(p.position))
    .sort((a, b) => (b.ratings.returnVision + b.ratings.speed) - (a.ratings.returnVision + a.ratings.speed) || a.id.localeCompare(b.id)).map(p => p.id);
  const ids = (pos: Position) => ranked(players, pos).map(p => p.id);
  const punters = ids('P'), kickers = ids('K');
  return {
    // FB is filled last so a roster without a fullback never pulls a line or tight end starter into it.
    offense: reorder(fillUnit(players, [...OFFENSE_SLOTS.filter(([s]) => s !== 'FB'), ['FB', 'FB']]), OFFENSE_SLOTS.map(([s]) => s)),
    defense: fillUnit(players, DEFENSE_SLOTS[front]),
    special: { K: kickers, P: punters, LS: ids('LS'), KR: returners.slice(0, 3), PR: returners.slice(0, 3), H: [punters[0], kickers[0]] },
  };
}

// ---------- colors ----------
const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const luminance = (hex: string) => { const [r, g, b] = rgb(hex).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export function contrastRatio(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}
function lab(hex: string): [number, number, number] {
  const [r, g, b] = rgb(hex).map(lin);
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
/** CIE76 ΔE. */
export function colorDistance(a: string, b: string): number {
  const [p, q] = [lab(a), lab(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}
const hsl = (h: number, s: number, l: number): string => {
  const k = (n: number) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return '#' + [f(0), f(8), f(4)].map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
};
const FIELD = '#1d4a2c';
const MIN_TEAM_DISTANCE = 20;
const PALETTE: readonly string[] = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8].flatMap(l => [0.5, 0.85].flatMap(sat => Array.from({ length: 36 }, (_, i) => hsl(i * 10, sat, l))))
  .filter(c => contrastRatio(c, FIELD) >= 1.6 && colorDistance(c, FIELD) > 20
    && Math.max(contrastRatio(c, '#ffffff'), contrastRatio(c, '#000000')) >= 4.5);
const textOn = (hex: string) => (contrastRatio('#ffffff', hex) >= contrastRatio('#000000', hex) ? '#ffffff' : '#000000');

export function generateTeams(rng: Rng, count: 16 | 32): TeamIdentity[] {
  const cities = rng.shuffle(CITIES).slice(0, count), nicknames = rng.shuffle(NICKNAMES).slice(0, count);
  const primaries: string[] = [];
  for (const c of rng.shuffle(PALETTE)) {
    if (primaries.length === count) break;
    if (primaries.every(p => colorDistance(p, c) >= MIN_TEAM_DISTANCE)) primaries.push(c);
  }
  if (primaries.length < count) throw new Error('palette too small for distinct team colors');
  return cities.map(([city, abbreviation], i) => {
    const primary = primaries[i];
    const secondary = rng.shuffle(PALETTE).find(c => colorDistance(c, primary) > 35) ?? '#ffffff';
    return { id: `T${String(i + 1).padStart(2, '0')}`, city, nickname: nicknames[i], abbreviation, colors: { primary, secondary, text: textOn(primary), secondaryText: textOn(secondary) } };
  });
}
