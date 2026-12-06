import { createRng, type Rng } from '@fgm/core';
import { overall, type Coach, type HomeSite, type League, type SituationTag, type Team } from '@fgm/people';
import { makeActor, offenseLineup, type Actor } from '../actors.js';
import { callDefensePlan, callOffensePlan } from '../books/call.js';
import type { GamePlan } from '../books/gameplan.js';
import { isSuccess, reportFromCoach, type OpponentReport, type UsageSummary } from '../books/opponent.js';
import { ENGINE_VERSION } from '../constants.js';
import { LIBRARY } from '../playbook/library/index.js';
import { situationOf } from '../playbook/situations.js';
import { alignOffense } from '../playbook/align.js';
import { mirrorFormation } from '../playbook/schema.js';
import { preSnap } from '../presnap/index.js';
import { disguiseChance } from '../presnap/disguise.js';
import { frontOf } from '../playbook/core.js';
import { chooseMotion, motionStillValid } from '../presnap/motion.js';
import { audibleFreedom, audiblePlay, audibleRule } from '../presnap/audible.js';
import { alertFor, defenseFreedom, defensiveCheck, defensiveCheckRule, rotationFor, type DefensePreSnap, type Tendency } from '../presnap/defense.js';
import { simulatePlay, type PlayResult } from '../play.js';
import { encodePlay, HZ, type PlayPhase, type PlayRecord, type Recording, type TeamMeta } from '../recording.js';
import { describe, weekOnePlans } from '../scrimmage.js';
import { ST_LIBRARY, type SpecialPlay } from '../special/library.js';
import { simulateSpecial, type SpecialResult } from '../special/play.js';
import { specialistFor } from '../special/units.js';
import { chasePassShift, FIRE_DRILL, fourthDown, garbageTime, protectLead, intentionalSafety, kickoffChoice, lastSecondFieldGoal, snapSeconds, spikeOrKneel, tempo, timeoutCall, tryChoice, type DecideInput, type Tempo } from './decide.js';
import { isNeutral, leanShift, type Lean } from './lean.js';
import { gapSeconds, type GapKind, MATCHUP_SECONDS } from './pace.js';
import { chooseAcceptance, deadBallFoul, enforce, FOUL_NAMES, kickFoulSpot, PENALTIES, preSnapFouls, type Flag } from './penalties.js';
import { RULES } from './rules.js';
import { applyScrimmage, applyTry, blockedKickKept, endOfPlay, kickingTeamRecovers, otCheck, returnTouchdown, safetyScored, startPossession, twoPointSituation, type DownFouls, type DownOutcome } from './score.js';
import { addExtras, adjust, benchFor, extrasFor, type Hypothesis, type Obs } from './adjust.js';
import { crowdNoise } from './crowd.js';
import { exposures, injuryChance, injuryTimeout, rollSeverity, severityText, type Injury } from './injury.js';
import { callTimeout, newGame, nextPeriod, other, runoff, stopReason, type GameState, type Side } from './state.js';
import { winProbability } from './wp.js';
import { conditionTags, goalChoice, weatherFamilyBias, weatherFor, weatherPassShift, windFor, type Weather } from './weather.js';

export interface GameOptions {
  league: League; homeId: string; awayId: string; seed: number;
  plans?: Record<Side, { offense: GamePlan; defense: GamePlan }>;
  lean?: Partial<Record<Side, Lean>>; playoff?: boolean; week?: number;
  /** Overrides the weather drawn from the home site's climate. */
  weather?: Weather;
  /** A preseason game (August weather; fewer injuries). */
  preseason?: boolean;
  /** What each side's defense knows of the other offense (its game-planning report); defaults to the opposing coaches' known tastes. */
  reports?: Partial<Record<Side, OpponentReport | null>>;
  /** Players who can't play this game (injured before it). */
  unavailable?: string[];
}
export type GamePlayRecord = PlayRecord & Required<Pick<PlayRecord, 'quarter' | 'clockBefore' | 'clockAfter' | 'timeouts' | 'phase' | 'flags' | 'gap'>> & {
  /** Scrimmage snaps: the offense's tempo to this snap. */
  tempo?: Tempo;
};
export interface TeamBox { plays: number; yards: number; passYards: number; rushYards: number; firstDowns: number; turnovers: number; penalties: number; penaltyYards: number }
export interface PlayerLine { side: Side; name: string; att: number; comp: number; car: number; rec: number; yds: number; td: number; int: number }
export interface GameRecord extends Recording {
  /** Players hurt in this game, in order. */
  injuries: Injury[];
  format: 2; plays: GamePlayRecord[]; final: { home: number; away: number };
  usage: Record<Side, UsageSummary>;
  box: { home: TeamBox; away: TeamBox; passing: Record<string, PlayerLine>; rushing: Record<string, PlayerLine>; receiving: Record<string, PlayerLine>;
    /** Scrimmage snaps played, by player id. */
    snaps: Record<string, number> };
  decisions: { t: number; side: Side; kind: string; note: string }[];
  /** Where the game was played and its conditions. */
  site: HomeSite; weather: Weather;
}

const meta = (t: Team): TeamMeta => ({ id: t.id, city: t.city, nickname: t.nickname, abbreviation: t.abbreviation, colors: t.colors });
const ordinal = (n: number) => ['1st', '2nd', '3rd', '4th'][n - 1] ?? `${n}th`;
const spotText = (x: number) => (x === 50 ? 'the 50' : x < 50 ? `their own ${x}` : `the opponent ${100 - x}`);
const pct = (p: number) => `${Math.round(p * 100)}%`;
const HASH = 3.08, MAX_RECORDS = 700;
const st = (id: string): SpecialPlay => ST_LIBRARY.find(p => p.id === id)!;
const pick = <T>(rng: Rng, xs: readonly T[]): T => xs[rng.int(0, xs.length - 1)];
const emptyBox = (): TeamBox => ({ plays: 0, yards: 0, passYards: 0, rushYards: 0, firstDowns: 0, turnovers: 0, penalties: 0, penaltyYards: 0 });

/** Play a full game: kickoffs, drives, special teams, penalties, the clock and every coaching decision, recorded for the broadcast (format 2). */
export function simulateGame(o: GameOptions): GameRecord {
  const rng = createRng(o.seed), lib = LIBRARY;
  const team = (id: string) => o.league.teams.find(t => t.id === id)!;
  const T: Record<Side, Team> = { home: team(o.homeId), away: team(o.awayId) };
  // Injuries come from their own stream, so a hurt player never changes the play he was hurt on.
  const injRng = createRng(o.seed).fork('injuries'), injuries: Injury[] = [], outUntil = new Map<string, number>(), pendingInjury: string[] = [];
  const excessTimeouts: Record<Side, number> = { home: 0, away: 0 };
  let scrimmageSnaps = 0;
  const preset = new Set(o.unavailable ?? []), benched = new Set<string>();
  const unavailable = (): ReadonlySet<string> => { const out = new Set([...preset, ...benched]); for (const [id, until] of outUntil) if (until > scrimmageSnaps) out.add(id); return out; };
  const coach = (side: Side, role: 'HC' | 'OC' | 'DC') => o.league.coaches.find(c => c.id === T[side].coachIds[role])! as Coach;
  const plans = o.plans ?? { home: weekOnePlans(o.league, T.home, T.away, lib), away: weekOnePlans(o.league, T.away, T.home, lib) };
  const names = new Map([...T.home.players, ...T.away.players].map(p => [p.id, `${p.firstName} ${p.lastName}`]));
  /** The kicker or punter the coach is counting on: the same man the kicking unit sends out (specialistFor). */
  const specialist = (side: Side, pos: 'K' | 'P'): Actor => makeActor(specialistFor(T[side], pos, unavailable()), 'O', pos, 0, 0, 0);
  const K = { get home() { return specialist('home', 'K'); }, get away() { return specialist('away', 'K'); } }, P = { get home() { return specialist('home', 'P'); }, get away() { return specialist('away', 'P'); } };
  const offRating = (side: Side) => { const t = T[side], ids = Object.values(t.depth.offense).map(x => x[0]).filter(Boolean), ps = t.players.filter(p => ids.includes(p.id));
    return ps.length ? ps.reduce((a, p) => a + overall(p.ratings, p.position), 0) / ps.length : 70; };
  const OR = { home: offRating('home'), away: offRating('away') };
  // Conditions come from their own stream, so the weather never moves another draw.
  const weather = o.weather ?? weatherFor(T.home.home, o.week ?? 1, createRng(o.seed).fork('weather'), { preseason: o.preseason });
  const cond = conditionTags(weather);
  /** Situation tags for a snap: the conditions, plus 'road' when the visitors have the ball. */
  const tagsFor = (offense: Side): SituationTag[] => (offense === 'away' ? [...cond, 'road'] : [...cond]);
  // Pre-snap choices draw from their own stream.
  const presnapRng = createRng(o.seed).fork('presnap');
  const fatigue = new Map<string, number>();
  const usage: Record<Side, UsageSummary> = { home: {}, away: {} };
  const box: GameRecord['box'] = { home: emptyBox(), away: emptyBox(), passing: {}, rushing: {}, receiving: {}, snaps: {} };
  const plays: GamePlayRecord[] = [], decisions: (GameRecord['decisions'][number] & { at: number })[] = [];
  const lastTempo: Partial<Record<Side, Tempo>> = {};
  // What each defense has seen of the other offense this game (calls by formation), and its game-planning report going in.
  const tendency: Record<Side, Tendency> = { home: {}, away: {} };
  const reports: Record<Side, OpponentReport | null> = { home: o.reports?.home !== undefined ? o.reports.home : reportFromCoach(coach('away', 'OC'), coach('away', 'DC')),
    away: o.reports?.away !== undefined ? o.reports.away : reportFromCoach(coach('home', 'OC'), coach('home', 'DC')) };
  let s = newGame({ playoff: o.playoff, openingKick: rng.chance(0.5) ? 'home' : 'away' });
  let drive = 0, losY = 0, lastPossession: Side | null = null;
  // Which way home attacks, reversed after the 1st and 3rd periods (spec §9, NFL 4-2-3). The team kicking off chooses the goal: with
  // a real wind, at its back in the 1st quarter; in the 3rd the second-half kicker takes the goal that gives it the wind in the 4th.
  const chooseGoal = (chooser: Side, wantsWindNow: boolean): 1 | -1 => { const d = goalChoice(weather, rng, wantsWindNow); return chooser === 'home' ? d : (-d as 1 | -1); };
  const windNote = (chooser: Side) => { if (weather.roof === 'open' && weather.windMph >= 10) note(chooser, 'wind', `${T[chooser].nickname} choose the goal to play the ${weather.windMph} mph wind.`); };
  let homeDir: 1 | -1 = chooseGoal(s.possession, true), period = 0;

  const dir = (side: Side): 1 | -1 => (side === 'home' ? homeDir : (-homeDir as 1 | -1));
  const absX = (side: Side, spot: number) => (dir(side) > 0 ? spot : 100 - spot);
  /** The conditions as `side` (with the ball) feels them: tags and the wind relative to its attack. */
  const ctxFor = (side: Side) => ({ tags: tagsFor(side), wind: windFor(weather, dir(side)) });
  const decide = (side: Side, extra: Partial<DecideInput> = {}): DecideInput => ({ s, hc: coach(side, 'HC'), rng, side, kicker: K[side], offenseRating: OR[side], ctx: ctxFor(side), ...extra });
  const weatherExtras = { alwaysShift: weatherPassShift(weather), familyBias: weatherFamilyBias(weather) };
  const note = (side: Side, kind: string, text: string) => decisions.push({ t: 0, at: plays.length, side, kind, note: text });
  windNote(s.possession);
  const teamName = (side: Side) => T[side].nickname;
  const newDriveCheck = () => { if (s.phase === 'scrimmage' && s.possession !== lastPossession) { lastPossession = s.possession; drive++; losY = 0; for (const [k, v] of fatigue) fatigue.set(k, v * 0.6); if (obs.length) review('drive'); } };
  // Players on the field tire. They get it back between series (×0.6) and at halftime (×0.25), so a starter rotated out sits the rest of the series.
  const addFatigue = (r: PlayResult) => {
    for (const [id, g] of Object.entries(r.fatigueGain)) fatigue.set(id, Math.min(1, (fatigue.get(id) ?? 0) + g));
  };

  /** Push a record with the game fields; its gap is settled when the next snap is known. */
  const push = (rec: PlayRecord, x: { phase: PlayPhase; before: GameState; flags?: GamePlayRecord['flags']; gap: GapKind; score?: PlayRecord['score'] }) => {
    const g: GamePlayRecord = { ...rec, index: plays.length, quarter: x.before.quarter, clockBefore: x.before.clock, clockAfter: s.clock, timeouts: { ...s.timeouts }, phase: x.phase,
      flags: x.flags ?? [], scoreBefore: { ...x.before.score }, scoreAfter: { ...s.score }, drive, gap: { kind: x.gap, seconds: gapSeconds(x.gap, 0) }, score: x.score, attack: rec.attack ?? dir(rec.offense) };
    if (x.phase === 'scrimmage' && rec.kind === 'play') g.tempo = lastTempo[rec.offense] ?? 'huddle';
    plays.push(g);
    if (rec.kind !== 'marker') for (const text of pendingInjury.splice(0)) marker('injury', text);
  };
  const marker = (kind: GapKind, summary: string) => {
    const side = s.possession, abs = absX(side, s.spot);
    push({ index: 0, kind: 'marker', startT: 0, duration: 0, t0: 0, offense: side, down: s.down, distance: s.distance, losX: abs, firstDownX: abs, offenseCall: { id: '', name: '' }, defenseCall: { id: '', name: '' },
      actors: [], hz: HZ, frames: [], events: [], checks: [], result: 'tackle', yards: 0, summary, scoreBefore: { ...s.score }, scoreAfter: { ...s.score }, drive, gap: { kind, seconds: 0 } },
    { phase: 'scrimmage', before: s, gap: kind });
  };
  /** Clock run-off; call afterClock once the play's record is pushed, so markers follow the play. */
  const clockRun = (seconds: number) => { const r = runoff(s, seconds); s = r.state; return r.events; };
  /** The two-minute warning stops the clock; a period that has run out moves on (a pending try is still played). */
  const afterClock = (events: string[]) => {
    if (events.includes('twoMinuteWarning')) { s = { ...s, running: false }; marker('twoMinute', 'Two-minute warning.'); }
    if (s.clock === 0) endPeriodIfDue();
  };
  const tick = (seconds: number) => afterClock(clockRun(seconds));
  const endPeriodIfDue = () => {
    if (s.clock > 0 || s.phase === 'try' || s.untimedDown || s.phase === 'end') return;
    const q = s.quarter, tied = s.score.home === s.score.away;
    // Overtime opens with its own coin toss (NFL 16-1-2): the visitors call it, the winner receives.
    const otReceiver: Side | undefined = q === 4 && tied ? (rng.chance(0.5) ? 'home' : 'away') : undefined;
    s = nextPeriod(s, { otReceiver });
    if (q === 2) for (const [k, v] of fatigue) fatigue.set(k, v * 0.25);   // halftime
    if (q === 2 || q === 4) { excessTimeouts.home = 0; excessTimeouts.away = 0; }
    if (q === 2) halftimeReview();
    if (otReceiver) note(otReceiver, 'coinToss', `${teamName(otReceiver)} win the overtime coin toss and will receive.`);
    if (s.phase !== 'end') { period++; homeDir = period % 2 === 1 ? (-homeDir as 1 | -1) : period === 2 ? chooseGoal(other(s.kickoffTo), false) : rng.chance(0.5) ? 1 : -1; if (period === 2) windNote(other(s.kickoffTo)); }
    marker(s.phase === 'end' ? 'quarter' : q === 2 ? 'half' : 'quarter', s.phase === 'end' ? 'Final.' : q === 2 ? 'Halftime.' : q === 4 ? 'End of regulation: overtime.' : `End of the ${ordinal(q)} quarter.`);
  };
  const encode = (r: PlayResult, side: Side, losX: number, summary: string): PlayRecord =>
    encodePlay(r, { index: plays.length, startT: 0, offense: side, losX, down: s.down, distance: s.distance, scoreBefore: { ...s.score }, drive, summary, names, dir: dir(side) });
  const ret = (receiving: Side, kickingTrails: boolean, kind: 'kick' | 'punt'): SpecialPlay =>
    kind === 'kick' ? (kickingTrails ? st('kr-hands') : st(pick(rng, ['kr-middle', 'kr-left', 'kr-right', 'kr-wall']))) : st(rng.chance(0.06) ? 'pr-block' : pick(rng, ['pr-middle', 'pr-left', 'pr-right']));

  // ---- Kickoffs and free kicks ------------------------------------------------------------------------------------------
  const kickoff = () => {
    const kicking = s.possession, receiving = other(kicking), before = s, free = s.phase === 'freeKick';
    const choice = free ? 'deep' : kickoffChoice(decide(kicking));
    if (choice === 'onside') note(kicking, 'onside', `${teamName(kicking)} try an onside kick (win chance ${pct(winProbability(s, kicking))}).`);
    const play = choice === 'onside' ? st('ko-onside') : choice === 'squib' ? st('ko-squib') : st(pick(rng, ['ko-deep-middle', 'ko-deep-middle', 'ko-deep-left', 'ko-deep-right']));
    const trails = s.quarter >= 4 && s.clock < 300 && s.score[kicking] < s.score[receiving];
    const rp = ret(receiving, trails, 'kick');
    const r = simulateSpecial({ kicking: T[kicking], receiving: T[receiving], play, ret: rp, losX: s.spot, losY: 0, seed: rng.int(1, 2 ** 31), fatigue, tags: [...cond], wind: windFor(weather, dir(kicking)), unavailable: unavailable() });
    hurt(r, a => (a.side === 'O' ? kicking : receiving));
    addFatigue(r);
    special(r, kicking, receiving, play, rp, before, 'kickoff', free ? 'Free kick' : 'Kickoff');
  };

  /**
   * Fouls on a kick the receivers ended up with (a return, fair catch, touchback or return touchdown): enforced by kickFoulSpot when the
   * offended coach accepts; fouls by both teams replay the kick. Updates `s`; returns the record's flags and the summary's note.
   * Fouls on a kick the kicking team kept are recorded but not enforced (rare: a face mask on a kicker who recovered his own kick).
   */
  const kickFlags = (r: SpecialResult, kicking: Side, receiving: Side, before: GameState, endRecv: number | null) => {
    const side = (f: Flag): Side => (f.side === 'O' ? kicking : receiving);
    if (!r.flags.length) return { flags: [] as GamePlayRecord['flags'], note: '', accepted: false, kf: null as ReturnType<typeof kickFoulSpot> | null };
    if (endRecv === null) return { flags: r.flags.map(f => ({ foul: f.foul, side: side(f), player: f.player, accepted: false })), note: ` Flag: ${r.flags.map(f => FOUL_NAMES[f.foul]).join(', ')} (no effect).`, accepted: false, kf: null };
    const kf = kickFoulSpot(endRecv, r.flags);
    let accepted = true;
    if (kf === 'replay') s = { ...before };
    else {
      const offended = r.flags.some(f => f.side === 'D') ? kicking : receiving;
      const accept = kf === 'safety' ? safetyScored(before, kicking) : startPossession(before, receiving, kf);
      accepted = chooseAcceptance(coach(offended, 'HC'), offended, { accept, decline: s }, rng) === 'accept';
      if (accepted) { s = accept; const by = other(offended); box[by].penalties++; }
    }
    const what = kf === 'replay' ? 'offsetting, kick again' : accepted ? 'accepted' : 'declined';
    return { flags: r.flags.map(f => ({ foul: f.foul, side: side(f), player: f.player, accepted })), note: ` Flag: ${r.flags.map(f => FOUL_NAMES[f.foul]).join(', ')} (${what}).`, accepted, kf };
  };

  /** Resolve a kickoff or punt result into the game state and a record. */
  const special = (r: SpecialResult, kicking: Side, receiving: Side, play: SpecialPlay, retPlay: SpecialPlay, before: GameState, phase: PlayPhase, label: string) => {
    const out = r.outcome, k = r.kick, losX = s.spot;
    let score: PlayRecord['score'], gap: GapKind = 'change', text: string;
    const n = (id?: string) => (id ? names.get(id) ?? id : 'the returner');
    if (out.safety) {
      // A safety by the kicking team (punt out of its end zone), or by the returner carried back into his own.
      const by = out.scoredBy === 'offense' ? kicking : receiving;
      s = safetyScored(s, by);
      score = { side: by, kind: 'safety' }; gap = 'score'; text = by === kicking ? `${label}: ${n(out.ballCarrier)} is tackled in the end zone. Safety!` : `${label}: safety.`;
    } else if (out.scoredBy === 'defense') {
      s = returnTouchdown(s, receiving, phase === 'kickoff');
      score = { side: receiving, kind: 'touchdown' }; gap = 'score'; text = `${label}: ${n(out.ballCarrier)} returns it for a TOUCHDOWN.`;
    } else if (out.possessionChange) {
      const spot = out.returnSpot ?? 25;
      s = startPossession(s, receiving, spot);
      text = k.touchback ? `${label}: touchback.` : k.fairCatch ? `${label}: fair catch at the ${spot}.` : `${label}: ${n(out.ballCarrier)} returns it to the ${spot < 50 ? 'own ' + spot : 'opponent ' + (100 - spot)}.`;
    } else {
      // The kicking team kept it: a recovered onside kick or muff (a first down), or a blocked punt it fell on (turnover on downs).
      const spot = Math.max(1, Math.min(99, out.spotX));
      if (phase === 'punt' && k.blocked) { s = blockedKickKept(before, spot); text = `${label}: blocked! Recovered behind the line; ${s.possession === kicking ? `${teamName(kicking)} keep it` : `${teamName(receiving)} take over`}.`; }
      else { s = kickingTeamRecovers(s, kicking, spot, phase === 'kickoff'); gap = 'change'; text = `${label}: recovered by the kicking team!`; }
    }
    const kept = out.safety || (!out.possessionChange && out.scoredBy !== 'defense');
    const kfl = kickFlags(r, kicking, receiving, before, kept ? null : out.scoredBy === 'defense' ? 100 : out.returnSpot ?? 25);
    if (kfl.accepted || kfl.kf === 'replay') {
      score = kfl.kf === 'safety' ? { side: kicking, kind: 'safety' } : undefined;
      gap = kfl.kf === 'safety' ? 'score' : kfl.kf === 'replay' ? 'huddle' : 'change';
      if (kfl.kf !== 'replay' && kfl.kf !== 'safety') text = `${label}: returned, then the flag: ${teamName(receiving)} ball at their own ${s.spot}.`;
    }
    text += kfl.note;
    const rec = encode(r, kicking, losX, text);
    rec.kind = 'special'; rec.offenseCall = { id: play.id, name: play.name };
    rec.defenseCall = { id: retPlay.id, name: retPlay.name };
    // The kick clock runs from the kick (a touchback takes none); the clock is stopped for the next snap.
    const ev = clockRun(k.touchback ? 0 : Math.max(0, Math.round(r.deadAt - (phase === 'kickoff' ? k.hang : 0))));
    s = { ...s, running: false };
    push(rec, { phase, before, gap, score, flags: kfl.flags });
    afterClock(ev);
  };

  // ---- Tries ------------------------------------------------------------------------------------------------------------
  const doTry = () => {
    const side = s.possession, opp = other(side), before = s;
    const choice = tryChoice(decide(side));
    if (choice === 'twoPoint') note(side, 'try', `${teamName(side)} go for two (up ${s.score[side] - s.score[opp]} before the try).`);
    let good = false, defensiveReturn = false, rec: PlayRecord;
    if (choice === 'kick') {
      const play = st('fg-standard'), block = st(pick(rng, ['fgb-middle', 'fgb-middle', 'fgb-left', 'fgb-right']));
      const r = simulateSpecial({ kicking: T[side], receiving: T[opp], play, ret: block, losX: 100 - RULES.patSpot, losY: 0, seed: rng.int(1, 2 ** 31), fatigue, tags: [...cond], wind: windFor(weather, dir(side)), unavailable: unavailable() });
    hurt(r, a => (a.side === 'O' ? side : opp));
      addFatigue(r);
      good = !!r.kick.good; defensiveReturn = r.outcome.scoredBy === 'defense';
      rec = encode(r, side, 100 - RULES.patSpot, `Extra point ${good ? 'is good' : r.kick.blocked ? 'is BLOCKED' : 'is no good'}${defensiveReturn ? ', returned for two' : ''}.`);
      rec.kind = 'special'; rec.offenseCall = { id: play.id, name: play.name }; rec.defenseCall = { id: block.id, name: block.name };
    } else {
      const sit = twoPointSituation(), losX = 100 - RULES.twoPointSpot;
      const oc = callOffensePlan(rng, coach(side, 'OC'), plans[side].offense, sit, lib, 0, 0, weatherExtras);
      const dc = callDefensePlan(rng, coach(opp, 'DC'), plans[opp].defense, sit, oc.play.personnel ?? '11', lib);
      const r = simulatePlay({ offense: T[side], defense: T[opp], play: oc.play, call: dc, flip: oc.flip, losX, losY: 0, down: 4, distance: RULES.twoPointSpot, fatigue, library: lib, seed: rng.int(1, 2 ** 31), tags: tagsFor(side), wind: windFor(weather, dir(side)), unavailable: unavailable() });
      hurt(r, a => (a.side === 'O' ? side : opp));
      addFatigue(r);
      good = r.outcome.end === 'touchdown' && r.outcome.scoredBy !== 'defense'; defensiveReturn = r.outcome.scoredBy === 'defense';
      rec = encode(r, side, losX, `Two-point try ${good ? 'is GOOD' : 'fails'}: ${describe(r, names, oc.play.name)}`);
      rec.offenseCall = { id: oc.play.id, name: oc.play.name }; rec.defenseCall = { id: dc.id, name: dc.name };
    }
    s = applyTry(s, { kind: choice === 'kick' ? 'kick' : 'twoPoint', good, defensiveReturn });
    const score: PlayRecord['score'] = good ? { side, kind: choice === 'kick' ? 'extraPoint' : 'twoPoint' } : defensiveReturn ? { side: opp, kind: 'defensiveTwo' } : undefined;
    push(rec, { phase: 'try', before, gap: 'score', score });
    endPeriodIfDue();
  };

  // ---- Field goals and punts --------------------------------------------------------------------------------------------
  const fieldGoal = () => {
    const side = s.possession, opp = other(side), before = s, losX = s.spot;
    const play = st('fg-standard'), block = st(pick(rng, ['fgb-middle', 'fgb-middle', 'fgb-left', 'fgb-right']));
    const r = simulateSpecial({ kicking: T[side], receiving: T[opp], play, ret: block, losX, losY, seed: rng.int(1, 2 ** 31), fatigue, tags: [...cond], wind: windFor(weather, dir(side)), unavailable: unavailable() });
    hurt(r, a => (a.side === 'O' ? side : opp));
    addFatigue(r);
    const yards = 100 - losX + 17, out = r.outcome;
    let score: PlayRecord['score'], text: string, gap: GapKind = 'change';
    if (r.kick.good) {
      s = otCheck({ ...s, score: { ...s.score, [side]: s.score[side] + 3 }, phase: 'kickoff', possession: side, spot: RULES.kickoffFrom, down: 1, distance: 10 }, side, 'fieldGoal');
      score = { side, kind: 'fieldGoal' }; gap = 'score'; text = `${yards}-yard field goal is GOOD.`;
    } else if (out.scoredBy === 'defense') {
      s = returnTouchdown(s, opp, false);
      score = { side: opp, kind: 'touchdown' }; gap = 'score'; text = `${yards}-yard field goal is BLOCKED and returned for a TOUCHDOWN.`;
    } else if (out.possessionChange) { s = startPossession(s, opp, out.returnSpot ?? 20); text = `${yards}-yard field goal ${r.kick.blocked ? 'is BLOCKED' : 'is no good'}.`; }
    else { s = blockedKickKept(before, out.spotX); text = `${yards}-yard field goal is BLOCKED; recovered behind the line${s.possession === side ? `: ${teamName(side)} keep it` : ''}.`; }
    const returned = !r.kick.good && (out.scoredBy === 'defense' || out.possessionChange);
    const kfl = kickFlags(r, side, opp, before, returned ? (out.scoredBy === 'defense' ? 100 : out.returnSpot ?? 20) : null);
    if (kfl.accepted || kfl.kf === 'replay') {
      score = kfl.kf === 'safety' ? { side, kind: 'safety' } : undefined;
      gap = kfl.kf === 'safety' ? 'score' : kfl.kf === 'replay' ? 'huddle' : 'change';
      if (kfl.kf !== 'replay' && kfl.kf !== 'safety') text = `${yards}-yard field goal ${r.kick.blocked ? 'is BLOCKED' : 'is no good'}; returned, then the flag: ${teamName(opp)} ball at their own ${s.spot}.`;
    }
    text += kfl.note;
    const rec = encode(r, side, losX, text);
    rec.kind = 'special'; rec.offenseCall = { id: play.id, name: play.name }; rec.defenseCall = { id: block.id, name: block.name };
    const ev = clockRun(Math.round(r.deadAt)); s = { ...s, running: false };
    push(rec, { phase: 'fieldGoal', before, gap, score, flags: kfl.flags });
    afterClock(ev);
  };
  const punt = () => {
    const side = s.possession, opp = other(side), before = s;
    if (intentionalSafety(decide(side))) {
      note(side, 'safety', `${teamName(side)} take an intentional safety rather than punt from their own ${s.spot}.`);
      s = safetyScored(s, opp);
      tick(6); s = { ...s, running: false };
      marker('score', `${teamName(side)} give up an intentional safety.`);
      plays[plays.length - 1].score = { side: opp, kind: 'safety' };
      return;
    }
    const play = st(s.spot >= 55 ? 'p-pooch' : pick(rng, ['p-standard', 'p-standard', 'p-left', 'p-right']));
    const rp = ret(opp, false, 'punt');
    const r = simulateSpecial({ kicking: T[side], receiving: T[opp], play, ret: rp, losX: s.spot, losY, seed: rng.int(1, 2 ** 31), fatigue, tags: [...cond], wind: windFor(weather, dir(side)), unavailable: unavailable() });
    hurt(r, a => (a.side === 'O' ? side : opp));
    addFatigue(r);
    special(r, side, opp, play, rp, before, 'punt', 'Punt');
  };

  // ---- Scrimmage --------------------------------------------------------------------------------------------------------
  const setGapOfLast = (kind: GapKind, nextSpotAbs: number) => {
    const last = plays.at(-1);
    if (!last || last.kind === 'marker' || last.gap.kind !== 'huddle') return;
    const f = last.frames.at(-1), travel = f ? Math.max(...Array.from({ length: 22 }, (_, i) => Math.abs(f[2 * i] / 20 - nextSpotAbs))) : 10;
    last.gap = { kind, seconds: gapSeconds(kind, Math.min(60, travel)) };
  };
  /** Run the clock to the snap (when it is running): a trailing team never lets it run out. False when the period or the possession changed. */
/** The fastest snap on a running clock: the race to spike. */
  const RACE_MIN = 6;
  const toSnap = (off: Side, seconds: () => number) => {
    if (!s.running) return true;
    // Racing the clock to get the snap off: only at the end of a half, only when not leading, and never faster than the race to spike
    // (RACE_MIN s); with less left the period ends (plan E: teams snapped with 0:01 left, even at the end of the 1st quarter).
    const want = seconds(), race = (s.quarter === 2 || s.quarter >= 4) && s.score[off] <= s.score[other(off)];
    tick(race ? Math.min(want, Math.max(RACE_MIN, s.clock - 1)) : want);
    return s.phase === 'scrimmage' && s.possession === off;
  };
  const snap = () => {
    const off = s.possession, def = other(off);
    if (s.untimedDown) s = { ...s, untimedDown: false };
    // Defensive timeout (trailing, clock running, last 2:00).
    if (timeoutCall(decide(def)) === 'defense') {
      const t = callTimeout(s, def);
      if (t) { s = t; note(def, 'timeout', `${teamName(def)} use a timeout to stop the clock (${s.timeouts[def]} left).`); marker('timeout', `Timeout, ${teamName(def)}.`); }
    }
    // The kick to end a half, on any down.
    const fgYards = 100 - s.spot + 17, lsfg = lastSecondFieldGoal(decide(off));
    if (lsfg !== 'none') {
      if (lsfg === 'timeout') {
        const wait = s.clock - rng.int(2, 4);
        if (wait > 0) tick(wait);   // run the clock down, then stop it for the kick
        const t = callTimeout(s, off); if (t) { s = t; marker('timeout', `Timeout, ${teamName(off)}, to set up the kick.`); }
      } else if (lsfg === 'fireDrill') tick(rng.int(FIRE_DRILL.min, FIRE_DRILL.max));   // the field-goal unit rushes on (decide.ts: enough clock left)
      note(off, 'fieldGoal', `${teamName(off)} kick a ${fgYards}-yard field goal with ${s.clock} seconds left.`);
      fieldGoal(); return;
    }
    const sk = spikeOrKneel(decide(off));
    if (sk === 'kneel' || sk === 'spike') {
      // Victory formation lets the play clock run down; a spike is a race to the line.
      setGapOfLast(sk, absX(off, s.spot));
      if (toSnap(off, () => (sk === 'kneel' ? RULES.playClock : snapSeconds('hurry', false, rng)))) clockPlay(sk);
      return;
    }
    if (timeoutCall(decide(off)) === 'offense') { const t = callTimeout(s, off); if (t) { s = t; note(off, 'timeout', `${teamName(off)} use a timeout (${s.timeouts[off]} left).`); marker('timeout', `Timeout, ${teamName(off)}.`); } }
    if (s.down === 4) {
      const fd = fourthDown({ s, hc: coach(off, 'HC'), kicker: K[off], punter: P[off], offenseRating: OR[off], rng, ctx: ctxFor(off) });
      const v = fd.values, alt = fd.choice === 'go' ? (v.punt >= v.fieldGoal ? `${pct(v.punt)} punting` : `${pct(v.fieldGoal)} kicking`) : `${pct(v.go)} going for it`;
      const what = fd.choice === 'go' ? 'Went for it' : fd.choice === 'punt' ? 'Punted' : 'Kicked a field goal';
      note(off, 'fourthDown', `${what} on 4th and ${s.distance} at ${spotText(s.spot)} (win chance ${pct(v[fd.choice])} vs ${alt}).`);
      if (fd.choice !== 'go') {
        if (toSnap(off, () => snapSeconds(lastTempo[off] ?? 'huddle', false, rng))) { if (fd.choice === 'punt') punt(); else fieldGoal(); }
        return;
      }
    }
    // Tempo: the clock runs off to the snap; the broadcast shows a hurry-up or cuts on a huddle.
    const tp = tempo(decide(off));
    if (tp !== (lastTempo[off] ?? 'huddle')) note(off, 'tempo', tp === 'hurry' ? `${teamName(off)} go to the hurry-up.` : tp === 'milk' ? `${teamName(off)} start milking the clock.` : `${teamName(off)} return to the huddle.`);
    lastTempo[off] = tp;
    if (tp === 'hurry') setGapOfLast('hurry', absX(off, s.spot));
    if (toSnap(off, () => snapSeconds(tp, false, rng))) scrimmagePlay();
  };

  /** A kneel or a spike: a short down with no play to simulate. */
  const clockPlay = (kind: 'kneel' | 'spike') => {
    const off = s.possession, before = s, abs = absX(off, s.spot);
    note(off, kind, kind === 'kneel' ? `${teamName(off)} kneel to run out the clock.` : `${teamName(off)} spike the ball to stop the clock.`);
    const yards = kind === 'kneel' ? -1 : 0, spot = Math.max(1, s.spot + yards);
    push({ index: 0, kind: 'play', startT: 0, duration: kind === 'kneel' ? 2 : 1, t0: 0, offense: off, down: s.down, distance: s.distance, losX: abs, firstDownX: absX(off, Math.min(100, s.spot + s.distance)),
      offenseCall: { id: kind, name: kind === 'kneel' ? 'Kneel' : 'Spike' }, defenseCall: { id: '', name: '' }, actors: [], hz: HZ, frames: [], events: [], checks: [],
      result: kind === 'kneel' ? 'tackle' : 'incomplete', yards, summary: kind === 'kneel' ? 'Quarterback kneels.' : 'Quarterback spikes the ball.', scoreBefore: { ...s.score }, scoreAfter: { ...s.score }, drive, gap: { kind: 'huddle', seconds: 1.5 } },
    { phase: kind, before, gap: kind === 'kneel' ? 'kneel' : 'huddle' });
    const g = plays.at(-1)!, secs = kind === 'kneel' ? 2 : 1;
    s = s.down === 4 ? { ...startPossession(s, other(off), 100 - spot), running: false } : { ...s, spot, down: (s.down + 1) as 2 | 3 | 4, distance: s.distance - yards, running: kind === 'kneel' };
    const ev = clockRun(secs); g.clockAfter = s.clock;
    afterClock(ev);
  };

  const scrimmagePlay = () => {
    const off = s.possession, def = other(off), before = s, losX = s.spot;
    const sit = situationOf({ down: s.down, distance: s.distance, losX, twoMinute: (s.quarter === 2 || s.quarter >= 4) && s.clock < RULES.twoMinute });
    const wp = winProbability(s, off), lean = o.lean?.[off] ?? null;
    const shift = (lean && isNeutral(sit, wp) ? leanShift(lean, coach(off, 'OC'), coach(off, 'HC')) : 0) + (garbageTime(s, off) ? -15 : 0);
    const oc = callOffensePlan(rng, coach(off, 'OC'), plans[off].offense, sit, lib, losY, shift, addExtras(addExtras(weatherExtras, extrasFor(hyps[off].offense).offense), { alwaysShift: chasePassShift(s, off) }));
    const dx = extrasFor(hyps[def].defense).defense, soft = protectLead(s, def);
    const dc = callDefensePlan(rng, coach(def, 'DC'), plans[def].defense, sit, oc.play.personnel ?? '11', lib, { blitzShift: (dx.blitzShift ?? 0) + (soft.blitzShift ?? 0), manShift: (dx.manShift ?? 0) + (soft.manShift ?? 0), stopsBias: { ...dx.stopsBias, deep: (dx.stopsBias?.deep ?? 0) + (soft.stopsBias?.deep ?? 0) } });
    // Pre-snap fouls: a false start or delay kills the play; offside rides along with it.
    const lineup = (side: Side, pers: string) => [...offenseLineup(T[side], pers as never, fatigue, unavailable()).entries()].map(([slot, p]) => makeActor(p, 'O', slot, 0, 0, 0));
    const defActors = T[def].players.filter(p => Object.values(T[def].depth.defense).some(ids => ids[0] === p.id)).map(p => makeActor(p, 'D', p.position, 0, 0, 0));
    const crowd = crowdNoise(T.home, s, off);
    const pre = preSnapFouls(rng, lineup(off, oc.play.personnel ?? '11'), defActors.filter(a => !unavailable().has(a.playerId)), { tags: tagsFor(off), crowd, tempo: lastTempo[off] === 'hurry', losX });
    const flagSide = (f: Flag): Side => (f.side === 'O' ? off : def);
    if (pre && PENALTIES[pre.foul].deadBall) {
      const db = deadBallFoul(s, pre);
      s = db.state;
      const name = FOUL_NAMES[pre.foul], by = flagSide(pre), yds = Math.abs(before.spot - s.spot);
      const extra = db.runoff ? ' and a 10-second runoff' : db.timeoutUsed ? `; ${teamName(off)} use a timeout to avoid the 10-second runoff` : '';
      push({ index: 0, kind: 'marker', startT: 0, duration: 0, t0: 0, offense: off, down: before.down, distance: before.distance, losX: absX(off, losX), firstDownX: absX(off, Math.min(100, losX + before.distance)),
        offenseCall: { id: oc.play.id, name: oc.play.name }, defenseCall: { id: '', name: '' }, actors: [], hz: HZ, frames: [], events: [], checks: [], result: 'tackle', yards: 0,
        summary: `${name}, ${teamName(by)}: ${yds} yards${extra}.`, scoreBefore: { ...s.score }, scoreAfter: { ...s.score }, drive, gap: { kind: 'huddle', seconds: 1.5 } },
      { phase: 'scrimmage', before, gap: 'huddle', flags: [{ foul: pre.foul, side: flagSide(pre), player: pre.player, accepted: true }] });
      box[by].penalties++; box[by].penaltyYards += yds;
      if (db.runoff) tick(db.runoff);
      return;
    }
    // Pre-snap: the offense may put a man in motion.
    const f0 = lib.formations.find(f => f.id === oc.play.formationId)!, aligned = alignOffense(oc.flip ? mirrorFormation(f0) : f0, losY);
    const motion = chooseMotion(presnapRng, oc.play, aligned, losY, coach(off, 'OC').preferences.motion, lastTempo[off] === 'hurry');
    // The defense may disguise its coverage; then the quarterback reads the look and the protection identifies the pressure.
    const disguise = presnapRng.chance(disguiseChance(coach(def, 'DC'), dc, frontOf(lib, dc, 'NT' in T[def].depth.defense)));
    let input = { offense: T[off], defense: T[def], play: oc.play, call: dc, flip: oc.flip, losX, losY, down: s.down, distance: s.distance, fatigue, library: lib,
      seed: rng.int(1, 2 ** 31), tags: tagsFor(off), wind: windFor(weather, dir(off)), crowd, unavailable: unavailable() };
    const psSeed = presnapRng.int(1, 2 ** 31);
    let presnap = preSnap(input, { motion, disguise, dc: coach(def, 'DC'), seed: psSeed });
    // The quarterback may check out of a bad look into another game-plan play with the same personnel (one audible a snap).
    const rule = audibleRule({ play: oc.play, box: presnap.look!.box, blockers: presnap.look!.blockers, protectors: presnap.look!.protectors, read: presnap.read, call: dc, shown: presnap.shown, sit });
    if (rule && presnapRng.chance(audibleFreedom(coach(off, 'OC'), presnap.look!.qbAwareness, crowd))) {
      const to = audiblePlay(presnapRng, rule, oc.play, plans[off].offense, lib, coach(off, 'OC'), sit);
      if (to) {
        input = { ...input, play: to };
        presnap = { ...preSnap(input, { motion: motion && to.formationId === oc.play.formationId && motionStillValid(motion, to) ? motion : null, disguise, dc: coach(def, 'DC'), seed: psSeed }), audible: { from: oc.play.name, to: to.name } };
      }
    }
    // The defense answers the final look: the signal caller may check the call (same front), the safeties spin for motion, and he may alert.
    const defCoach = coach(def, 'DC'), look = presnap.look!, caller = look.caller;
    let call = dc, defCheck: DefensePreSnap['check'] = null;
    const drule = defensiveCheckRule({ family: lib.formations.find(f => f.id === input.play.formationId)!.family, personnel: input.play.personnel ?? '11', box: look.box,
      boxBlockers: look.blockers, call, motion: presnap.motion, sit });
    if (drule && presnapRng.chance(defenseFreedom(defCoach, caller))) {
      const to = defensiveCheck(presnapRng, drule, call, plans[def].defense, lib, defCoach, sit);
      if (to) { defCheck = { from: call.name, to: to.name }; call = to; }
    }
    const rotation = rotationFor(call, presnap.motion, look.strengthMoved);
    if (rotation) call = { ...call, rotate: rotation };
    const alertKind = alertFor(presnapRng, caller, defCoach, input.play.formationId, tendency[def], reports[def], sit);
    if (call !== dc) {
      input = { ...input, call };
      presnap = { ...preSnap(input, { motion: presnap.motion, disguise, dc: defCoach, seed: psSeed }), audible: presnap.audible };
    }
    presnap = { ...presnap, defense: { check: defCheck, alert: alertKind ? { player: caller.id, kind: alertKind } : null, rotation } };
    const play = input.play;
    const r = simulatePlay({ ...input, presnap });
    const injuredSides = hurt(r, a => (a.side === 'O' ? off : def), true);
    obs.push({ offense: off, play: input.play, call, gain: r.outcome.yards, success: isSuccess(s.down, s.distance, r.outcome.yards), sack: r.outcome.end === 'sack', completion: !!r.outcome.stats.completion,
      passYards: r.outcome.stats.passYards ?? 0, losers: [...new Set(r.checks.filter(c => c.kind === 'passBlock' && !c.ok).map(c => c.actors[0].slice(2)).filter(x => ['LT', 'LG', 'C', 'RG', 'RT'].includes(x)))] });
    scrimmageSnaps++;
    for (const a of r.actors) box.snaps[a.playerId] = (box.snaps[a.playerId] ?? 0) + 1;
    const tf = (tendency[def][play.formationId] ??= { run: 0, pass: 0, screen: 0 });
    tf[play.screen ? 'screen' : play.kind]++;
    addFatigue(r);
    const out = r.outcome, flags = [...r.flags, ...(pre ? [pre] : [])];
    const dout: DownOutcome = { gain: out.yards, end: out.end, possessionChange: out.possessionChange, returnSpot: out.returnSpot, scoredBy: out.scoredBy, safety: out.safety, touchback: out.touchback };
    let accepted = false, next: GameState;
    if (flags.length) {
      const opts = enforce(s, dout, flags), offended = flags.every(f => f.side === 'O') ? def : flags.every(f => f.side === 'D') ? off : null;
      accepted = offended ? chooseAcceptance(coach(offended, 'HC'), offended, opts, rng) === 'accept' : true;
      next = accepted ? opts.accept : opts.decline;
      if (accepted && offended) { const by = other(offended); box[by].penalties++; box[by].penaltyYards += Math.max(...flags.map(f => PENALTIES[f.foul].yards)); }
    } else next = applyScrimmage(s, dout).state;
    const scoredNow = next.score.home !== s.score.home || next.score.away !== s.score.away;
    let score: PlayRecord['score'];
    if (scoredNow) {
      const side: Side = next.score.home !== s.score.home ? 'home' : 'away', pts = next.score[side] - s.score[side];
      score = { side, kind: pts === 2 ? 'safety' : 'touchdown' };
    }
    // Usage and box score (a play wiped out by an accepted penalty still counts as a call).
    const gain = out.yards, u = usage[off][play.id] ?? { calls: 0, successes: 0 };
    usage[off][play.id] = { calls: u.calls + 1, successes: u.successes + (!accepted && isSuccess(before.down, before.distance, gain) ? 1 : 0) };
    const du = usage[def][call.id] ?? { calls: 0, successes: 0 };
    usage[def][call.id] = { calls: du.calls + 1, successes: du.successes + (!accepted && !isSuccess(before.down, before.distance, gain) ? 1 : 0) };
    if (!accepted) tally(r, off, def);
    const firstDown = !accepted && next.possession === off && next.down === 1 && next.phase === 'scrimmage';
    if (firstDown) box[off].firstDowns++;
    const audibleText = presnap.audible ? `Audible: ${names.get(r.actors.find(a => a.id === 'O:QB')!.playerId)} checks from ${presnap.audible.from} to ${presnap.audible.to}. ` : '';
    const alertBy = presnap.defense?.alert ? r.actors.find(a => a.id === presnap.defense!.alert!.player) : undefined;
    const defText = (defCheck ? `Defensive check: ${defCheck.from} to ${defCheck.to}. ` : '') + (alertBy ? `${names.get(alertBy.playerId)} alerts ${alertKind}. ` : '');
    const summary = `${ordinal(before.down)} & ${before.distance} at ${spotText(losX)}: ${audibleText}${defText}${describe(r, names, play.name)}${flags.length ? ` Flag: ${flags.map(f => FOUL_NAMES[f.foul]).join(', ')} (${accepted ? 'accepted' : 'declined'}).` : ''}`;
    const rec = encode(r, off, losX, summary);
    rec.offenseCall = { id: play.id, name: play.name }; rec.defenseCall = { id: call.id, name: call.name };
    rec.presnap = { ...(presnap.motion ? { motion: r.actors.findIndex(a => a.id === `O:${presnap.motion!.slot}`) } : {}), ...(presnap.shown ? { disguised: true } : {}), ...(presnap.protectionMiss ? { protectionMiss: true } : {}), ...(presnap.audible ? { audible: presnap.audible } : {}),
      ...(defCheck ? { defCheck } : {}), ...(alertBy ? { alert: { player: r.actors.indexOf(alertBy), kind: alertKind!, correct: alertKind === (play.screen ? 'screen' : play.kind) } } : {}), ...(rotation ? { rotation: true } : {}) };
    // Clock: the play's own seconds, then whether it keeps running to the next snap.
    const prevQ = s.quarter;
    s = next;
    const stop = stopReason({ end: out.end, quarter: before.quarter, clock: Math.max(0, before.clock - Math.round(r.deadAt)), firstDown, possessionChange: s.possession !== off, scored: scoredNow, penalty: accepted });
    const r2 = runoff(s, Math.round(r.deadAt)); s = { ...r2.state, running: stop !== 'stopped' };
    if (r2.events.includes('twoMinuteWarning')) s = { ...s, running: false };
    // Injury timeouts (NFL 4-5-3/4): free before the two-minute warning; after it a charged timeout, else an excess one.
    for (const side of injuredSides) {
      const it = injuryTimeout(s, side, { exempt: s.possession !== off || scoredNow, excessUsed: excessTimeouts[side], bothTeams: injuredSides.size === 2, foul: accepted && flags.length > 0,
        warningNow: r2.events.includes('twoMinuteWarning') });
      if (it.charged === 'none') continue;
      s = it.state;
      if (it.charged === 'excess') excessTimeouts[side]++;
      if (it.penaltyYards) { box[side].penalties++; box[side].penaltyYards += it.penaltyYards; }
      note(side, 'injuryTimeout', `Injury timeout: ${it.charged === 'timeout' ? `${teamName(side)} charged a timeout` : `excess timeout on the ${teamName(side)}`}${it.runoff ? ', 10-second runoff' : ''}${it.penaltyYards ? `, ${it.penaltyYards} yards` : ''}.`);
    }
    const expired = s.clock === 0 && prevQ === s.quarter;
    const fouls: DownFouls = !flags.length || !accepted ? 'none' : flags.every(f => f.side === 'D') ? 'defense' : flags.every(f => f.side === 'O') ? 'offense' : 'offsetting';
    const gapKind: GapKind = scoredNow ? 'score' : s.possession !== off || s.phase !== 'scrimmage' ? 'change' : 'huddle';
    if (out.end !== 'incomplete' && out.end !== 'throwaway' && s.possession === off) { const f = r.frames.at(-1)!; if (f.holder >= 0) losY = Math.max(-HASH, Math.min(HASH, f.pos[2 * f.holder + 1])); }
    push(rec, { phase: 'scrimmage', before, gap: gapKind, score, flags: flags.map(f => ({ foul: f.foul, side: flagSide(f), player: f.player, accepted })) });
    if (r2.events.includes('twoMinuteWarning')) marker('twoMinute', 'Two-minute warning.');
    // NFL 4-8-2: a period may be extended by an untimed down (an accepted defensive foul, offsetting fouls) at the end of a half.
    if (expired) { const e = endOfPlay(s, true, fouls); if (e.untimedDown) { s = e; return; } endPeriodIfDue(); }
  };

  /** Roll injuries for everyone on the field (exposure, durability, fatigue); the marker follows the play's record. Returns the hurt teams. */
  const hurt = (r: PlayResult, sideOf: (a: Actor) => Side, scrimmage = false): Set<Side> => {
    const sides = new Set<Side>(), pos = new Map([...T.home.players, ...T.away.players].map(p => [p.id, p.position]));
    for (const { actor, weight } of exposures(r)) {
      if (!injRng.chance(injuryChance(actor, weight, { tags: [...cond] }, { preseason: o.preseason }))) continue;
      const side = sideOf(actor), { severity, part } = rollSeverity(injRng), name = names.get(actor.playerId) ?? actor.playerId;
      injuries.push({ playerId: actor.playerId, side, name, part, severity, playIndex: plays.length });
      outUntil.set(actor.playerId, severity.kind === 'plays' ? scrimmageSnaps + (scrimmage ? 1 : 0) + severity.plays : Infinity);
      pendingInjury.push(`Injury: ${name} (${pos.get(actor.playerId)}, ${teamName(side)}), ${part}: ${severityText(severity)}.`);
      sides.add(side);
    }
    return sides;
  };

  // Coaches' adjustments (spec §11.4): observations per scrimmage play, hypotheses per team and unit, reviewed every change of possession and at halftime.
  const adjRng = createRng(o.seed).fork('adjust'), obs: Obs[] = [];
  let halfStart = 0;
  const hyps: Record<Side, Record<'offense' | 'defense', Hypothesis[]>> = { home: { offense: [], defense: [] }, away: { offense: [], defense: [] } };
  const review = (window: 'drive' | 'half') => {
    for (const side of ['home', 'away'] as const) for (const unit of ['offense', 'defense'] as const) {
      const role = unit === 'offense' ? 'OC' : 'DC', r = adjust(adjRng, obs.slice(halfStart), { side, unit, coach: coach(side, role), hc: coach(side, 'HC'), window, active: hyps[side][unit] });
      hyps[side][unit] = r.active;
      for (const h of r.added) note(side, 'adjustment', `${teamName(side)} ${role}: ${h.note}; adjusting${window === 'half' ? ' at halftime' : ''}.`);
      for (const h of r.dropped) note(side, 'adjustment', `${teamName(side)} ${role}: no longer sees that ${h.note}.`);
      for (const h of r.vetoed) note(side, 'adjustment', `${teamName(side)} head coach overrules the ${role}: ${h.note}, but no change.`);
    }
  };
  const halftimeReview = () => {
    review('half');
    for (const side of ['home', 'away'] as const) {
      const id = benchFor(obs.slice(halfStart), T[side], side, unavailable());
      if (id) { benched.add(id); note(side, 'adjustment', `${teamName(side)} bench ${names.get(id)} (${Object.entries(T[side].depth.offense).find(([, ids]) => ids.includes(id))?.[0] ?? 'OL'}) for poor play.`); }
    }
    halfStart = obs.length;
  };

  const tally = (r: PlayResult, off: Side, def: Side) => {
    const o2 = r.outcome, st2 = o2.stats, line = (bucket: Record<string, PlayerLine>, id: string, side: Side) => (bucket[id] ??= { side, name: names.get(id) ?? id, att: 0, comp: 0, car: 0, rec: 0, yds: 0, td: 0, int: 0 });
    const td = o2.end === 'touchdown' && o2.scoredBy !== 'defense' ? 1 : 0;
    box[off].plays++;
    if (st2.passAtt) { const l = line(box.passing, st2.passAtt, off); l.att++; if (st2.completion) { l.comp++; l.yds += o2.yards; l.td += td; } if (st2.int) l.int++; }
    if (st2.completion && o2.ballCarrier) { const l = line(box.receiving, o2.ballCarrier, off); l.rec++; l.yds += o2.yards; l.td += td; box[off].passYards += o2.yards; }
    if (st2.rushAtt) { const l = line(box.rushing, st2.rushAtt, off); l.car++; l.yds += o2.yards; l.td += td; box[off].rushYards += o2.yards; }
    if (!o2.possessionChange) box[off].yards += o2.yards;
    if (o2.possessionChange) box[off].turnovers++;
    void def;
  };

  // ---- The game ---------------------------------------------------------------------------------------------------------
  while (s.phase !== 'end' && plays.length < MAX_RECORDS) {
    newDriveCheck();
    if (s.phase === 'kickoff' || s.phase === 'freeKick') kickoff();
    else if (s.phase === 'try') doTry();
    else if (s.clock === 0 && !s.untimedDown) endPeriodIfDue();
    else snap();
  }
  // An overtime score ends the game from score.ts (otCheck), not at a period break: close it here.
  if (s.phase === 'end' && plays.at(-1)?.summary !== 'Final.') marker('quarter', 'Final.');

  // A hurry-up or the race to spike lasts until the furthest player has reached his spot in the next formation.
  plays.forEach((p, i) => {
    if ((p.gap.kind !== 'hurry' && p.gap.kind !== 'spike') || !p.frames.length) return;
    const next = plays.slice(i + 1).find(q => q.frames.length);
    if (!next || next.kind !== 'play') return;   // a kicking unit comes on instead: keep the estimate
    const last = p.frames.at(-1)!, first = next.frames[0], from = new Map(p.actors.map((a, k) => [a.playerId, k]));
    const travel = Math.max(0, ...next.actors.map((a, k) => { const j = from.get(a.playerId); return j === undefined ? 0 : Math.hypot(first[2 * k] - last[2 * j], first[2 * k + 1] - last[2 * j + 1]) / 20; }));
    p.gap = { kind: p.gap.kind, seconds: gapSeconds(p.gap.kind, travel) };
  });
  // Broadcast timeline: each record starts after the previous one's play and gap.
  let t = MATCHUP_SECONDS;   // the matchup card comes first
  for (const p of plays) { p.startT = Math.round(t * 1000) / 1000; t += p.duration + p.gap.seconds; }
  const out: GameRecord = {
    format: 2, engineVersion: ENGINE_VERSION, seed: o.seed, league: { seed: o.league.seed, teamCount: o.league.teams.length }, home: meta(T.home), away: meta(T.away),
    plays, final: { ...s.score }, usage, box, injuries, site: { ...T.home.home }, weather,
    decisions: decisions.map(d => ({ t: plays[Math.min(d.at, plays.length - 1)]?.startT ?? 0, side: d.side, kind: d.kind, note: d.note })),
  };
  return out;
}
