import { createRng } from '@fgm/core';
import type { League, Team } from '@fgm/people';
import { callDefensePlan, callOffensePlan } from './books/call.js';
import { buildGamePlan, type GamePlan } from './books/gameplan.js';
import { generatePlaybook } from './books/playbook.js';
import { reportFromCoach } from './books/opponent.js';
import { ENGINE_VERSION } from './constants.js';
import { gapSeconds } from './game/pace.js';
import { LIBRARY } from './playbook/library/index.js';
import { situationOf } from './playbook/situations.js';
import type { Library } from './playbook/schema.js';
import { simulatePlay, type PlayOutcome, type PlayResult } from './play.js';
import { encodePlay, HZ, type PlayRecord, type Recording, type TeamMeta } from './recording.js';

export interface ScrimmageOptions {
  league: League; homeId: string; awayId: string; seed: number; drivesEach: number; gapSeconds?: number; library?: Library;
  /** Each side's week plans. Without them, each team's books and week-1 plans are built from its coordinators. Plans never change inside a scrimmage. */
  plans?: Record<'home' | 'away', { offense: GamePlan; defense: GamePlan }>;
}

/** Week-1 game plans for a team against an opponent, from freshly generated books. */
export function weekOnePlans(league: League, team: Team, opp: Team, lib: Library): { offense: GamePlan; defense: GamePlan } {
  const coach = (t: Team, r: 'OC' | 'DC') => league.coaches.find(c => c.id === t.coachIds[r])!, sc = reportFromCoach(coach(opp, 'OC'), coach(opp, 'DC'));
  const mk = (side: 'offense' | 'defense') => { const c = coach(team, side === 'offense' ? 'OC' : 'DC');
    return buildGamePlan({ book: generatePlaybook(c, side, lib), coach: c, team, opponent: sc, opponentId: opp.id, previous: null, usage: {}, week: 1, lib }); };
  return { offense: mk('offense'), defense: mk('defense') };
}

const meta = (t: Team): TeamMeta => ({ id: t.id, city: t.city, nickname: t.nickname, abbreviation: t.abbreviation, colors: t.colors });
const ordinal = (n: number) => ['1st', '2nd', '3rd', '4th'][n - 1] ?? `${n}th`;
const spotText = (x: number) => (x === 50 ? 'midfield' : x < 50 ? `own ${x}` : `opponent ${100 - x}`);
const HASH = 3.08;

export function describe(r: PlayResult, names: ReadonlyMap<string, string>, playName: string): string {
  const n = (id?: string) => (id ? names.get(id) ?? id : 'someone'), o = r.outcome, y = o.yards;
  const yd = (v: number) => `${Math.abs(v)} yard${Math.abs(v) === 1 ? '' : 's'}`;
  const gain = y === 0 ? 'no gain' : y > 0 ? yd(y) : `a loss of ${yd(y)}`;
  const tk = o.tackler ? ` (tackle by ${n(o.tackler)})` : '';
  switch (o.end) {
    case 'incomplete': return `${playName}: ${n(o.passer)} pass incomplete, intended for ${n(o.target)}.`;
    case 'throwaway': return `${playName}: ${n(o.passer)} throws it away.`;
    case 'interception': return `${playName}: ${n(o.passer)} pass intercepted by ${n(o.stats.int)}.`;
    case 'sack': return `${playName}: ${n(o.ballCarrier)} sacked for ${gain}${tk}.`;
    case 'touchdown': return o.stats.completion ? `${playName}: ${n(o.passer)} pass to ${n(o.ballCarrier)}, ${yd(y)} TOUCHDOWN.` : `${playName}: ${n(o.ballCarrier)} ${r.events.some(e => e.kind === 'scramble') ? 'scrambles' : 'runs'} ${yd(y)} for a TOUCHDOWN.`;
    case 'fumble': return `${playName}: ${n(o.ballCarrier)} fumbles; the defense recovers.`;
    default: {
      const ob = o.end === 'outOfBounds' ? ', out of bounds' : '';
      const verb = r.events.some(e => e.kind === 'scramble') ? 'scrambles' : 'runs';
      return o.stats.completion ? `${playName}: ${n(o.passer)} pass complete to ${n(o.ballCarrier)} for ${gain}${ob}${tk}.` : `${playName}: ${n(o.ballCarrier)} ${verb} for ${gain}${ob}${tk}.`;
    }
  }
}

/** Where the other team takes over after a turnover: the spot, or a touchback for an end-zone interception. */
export function turnoverSpot(out: Pick<PlayOutcome, 'end' | 'spotX'> & { returnSpot?: number }): number { return out.returnSpot ?? (out.spotX >= 100 ? 20 : 100 - out.spotX); }

export function simulateScrimmage(o: ScrimmageOptions): Recording {
  const lib = o.library ?? LIBRARY, gap = o.gapSeconds ?? gapSeconds('huddle', 0), rng = createRng(o.seed);
  const team = (id: string) => o.league.teams.find(t => t.id === id)!;
  const home = team(o.homeId), away = team(o.awayId);
  const coach = (t: Team, role: 'OC' | 'DC') => o.league.coaches.find(c => c.id === t.coachIds[role])!;
  const plans = o.plans ?? { home: weekOnePlans(o.league, home, away, lib), away: weekOnePlans(o.league, away, home, lib) };
  const names = new Map([...home.players, ...away.players].map(p => [p.id, `${p.firstName} ${p.lastName}`]));
  const fatigue = new Map<string, number>();
  const plays: PlayRecord[] = [];
  const score = { home: 0, away: 0 };
  let offense = 'home' as 'home' | 'away', drive = 0, drivesStarted = 0, startT = 0;
  let losX = 25, down = 1, distance = 10, losY = 0, playsInDrive = 0;
  const newDrive = (side: 'home' | 'away', spot: number) => { offense = side; losX = spot; down = 1; distance = Math.min(10, 100 - spot); losY = 0; playsInDrive = 0; drive = drivesStarted++; for (const [k, v] of fatigue) fatigue.set(k, v * 0.6); };
  const other = (s: 'home' | 'away') => (s === 'home' ? 'away' : 'home') as 'home' | 'away';
  newDrive('home', 25);
  const push = (p: PlayRecord) => { p.gap = { kind: 'huddle', seconds: gap }; plays.push(p); startT += p.duration + gap; };
  const abstractPunt = (why: string) => {
    const land = losX + 40, recv = land >= 100 ? 20 : 100 - land;
    const absLos = offense === 'home' ? losX : 100 - losX;
    push({ index: plays.length, kind: 'abstractPunt', startT, duration: 3, t0: 0, offense, down, distance, losX: absLos, firstDownX: absLos, offenseCall: { id: 'punt', name: 'Punt' },
      defenseCall: { id: 'return', name: 'Return' }, actors: [], hz: HZ, frames: [], events: [], checks: [], result: 'abstractPunt', yards: 0,
      summary: `${ordinal(down)} & ${distance} at ${spotText(losX)}: ${why}. Abstract punt (stand-in until special teams): ball to the receiving team's ${recv}.`,
      scoreBefore: { ...score }, scoreAfter: { ...score }, drive, gap: { kind: 'huddle', seconds: gap } });
    return recv;
  };

  while (drivesStarted <= o.drivesEach * 2 && plays.length < 400) {
    const offTeam = offense === 'home' ? home : away, defTeam = offense === 'home' ? away : home;
    let ended: 'score' | 'turnover' | 'punt' | null = null, nextSpot = 25, nextSideOf: 'home' | 'away' | undefined;
    if (down === 4 && !(distance <= 2 && losX > 45)) { nextSpot = abstractPunt('fourth down'); ended = 'punt'; }
    else if (playsInDrive >= 20) { nextSpot = abstractPunt('drive limit'); ended = 'punt'; }
    else {
      const sit = situationOf({ down, distance, losX });
      const oc = callOffensePlan(rng, coach(offTeam, 'OC'), plans[offense].offense, sit, lib, losY);
      const dc = callDefensePlan(rng, coach(defTeam, 'DC'), plans[other(offense)].defense, sit, oc.play.personnel ?? '11', lib);
      const r = simulatePlay({ offense: offTeam, defense: defTeam, play: oc.play, call: dc, flip: oc.flip, losX, losY, down: down as 1 | 2 | 3 | 4, distance,
        fatigue, library: lib, seed: rng.int(1, 2 ** 31), tags: offense === 'away' ? ['road'] : [] });
      for (const [id, g] of Object.entries(r.fatigueGain)) fatigue.set(id, Math.min(1, (fatigue.get(id) ?? 0) + g));
      const before = { ...score };
      const summary = `${ordinal(down)} & ${distance} at ${spotText(losX)}: ${describe(r, names, oc.play.name)}`;
      const rec = encodePlay(r, { index: plays.length, startT, offense, losX, down, distance, scoreBefore: before, drive, summary, names, dir: offense === 'home' ? 1 : -1 });
      rec.offenseCall = { id: oc.play.id, name: oc.play.name }; rec.defenseCall = { id: dc.id, name: dc.name };
      const out = r.outcome;
      let nextSide = other(offense);
      if (out.scoredBy === 'defense') { score[other(offense)] += 7; ended = 'score'; nextSide = offense; }
      else if (out.end === 'touchdown') { score[offense] += 7; ended = 'score'; }
      else if (out.safety) { score[other(offense)] += 2; ended = 'punt'; nextSpot = 40; }
      else if (out.possessionChange) { ended = 'turnover'; nextSpot = turnoverSpot(out); }
      if (ended) nextSideOf = nextSide;
      rec.scoreAfter = { ...score };
      push(rec);
      playsInDrive++;
      if (!ended) {
        const gain = out.spotX - losX; losX = out.spotX;
        const endCarrier = r.frames.at(-1)!.pos, holderIdx = r.frames.at(-1)!.holder;
        if (out.end !== 'incomplete' && out.end !== 'throwaway' && holderIdx >= 0) losY = Math.max(-HASH, Math.min(HASH, endCarrier[2 * holderIdx + 1]));
        if (gain >= distance) { down = 1; distance = Math.min(10, 100 - losX); }
        else if (down === 4) { ended = 'turnover'; nextSpot = 100 - losX; }
        else { down++; distance -= gain; }
      }
    }
    if (ended) {
      if (drivesStarted >= o.drivesEach * 2) break;
      newDrive(nextSideOf ?? other(offense), ended === 'score' ? 25 : nextSpot);
    }
  }
  return { format: 1, engineVersion: ENGINE_VERSION, seed: o.seed, league: { seed: o.league.seed, teamCount: o.league.teams.length }, home: meta(home), away: meta(away), plays };
}
