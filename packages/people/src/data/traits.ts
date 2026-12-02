import type { Position, RatingKey } from '@fgm/core';
import type { SituationTag, Trait } from '../types.js';

export const TRAIT_CHECK_CAP = 8;

const t = (id: string, name: string, description: string, positions: Position[] | 'any', tags: SituationTag[],
  mods: Partial<Record<RatingKey, number>>, rarity = 2): Trait =>
  ({ id, name, description, positions, tags, mods, rarity, negative: Object.values(mods).some(v => v! < 0) });

const CARRIERS: Position[] = ['QB', 'RB', 'FB', 'WR', 'TE'];
const OL: Position[] = ['OT', 'OG', 'C'];
const DB: Position[] = ['CB', 'S'];

export const TRAITS: readonly Trait[] = [
  // Positive
  t('punt_returner', 'Punt Returner', 'Reads punt coverage lanes well and makes the first defender miss.', ['RB', 'WR', 'CB', 'S'], ['puntReturn'], { returnVision: 5, catchSecurity: 3 }),
  t('kick_returner', 'Kick Returner', 'Hits the seam on kickoffs with conviction and speed.', ['RB', 'WR', 'CB', 'S'], ['kickReturn'], { returnVision: 5, acceleration: 3 }),
  t('third_down_back', 'Third-Down Back', 'Trusted in blitz pickup and as a safety valve on third down.', ['RB', 'FB'], ['thirdDown'], { passBlockPower: 4, passBlockFinesse: 4, hands: 3 }),
  t('press_specialist', 'Press Specialist', 'Wins at the line by disrupting releases.', ['CB'], ['manCoverage'], { press: 5 }),
  t('shutdown_corner', 'Shutdown Corner', 'Mirrors receivers in man coverage when it matters most.', ['CB'], ['manCoverage', 'thirdDown'], { manCoverage: 5 }, 1),
  t('cold_weather', 'Cold Weather Player', 'Comfortable and sure-handed in freezing conditions.', 'any', ['coldWeather'], { composure: 3, ballSecurity: 3, hands: 3 }),
  t('hot_weather', 'Heat Tolerant', 'Keeps their legs late in hot, humid games.', 'any', ['hotWeather'], { stamina: 4 }),
  t('red_zone_threat', 'Red Zone Threat', 'Wins contested catches in tight space near the goal line.', ['WR', 'TE'], ['redZone'], { contestedCatch: 5, routeRelease: 3 }),
  t('ball_hawk', 'Ball Hawk', 'Tracks the ball in the air and attacks it at the catch point.', ['CB', 'S', 'LB'], ['deepPass', 'shortPass'], { ballSkills: 5 }, 1),
  t('clutch_kicker', 'Clutch Kicker', 'Steady when the game rides on the kick.', ['K'], ['closeGame'], { kickAccuracy: 5, composure: 4 }, 1),
  t('big_leg', 'Big Leg', 'Has distance to spare on long field goals.', ['K'], ['fieldGoal'], { kickPower: 5 }),
  t('coffin_corner', 'Coffin Corner Punter', 'Places punts inside the 10 with consistency.', ['P'], ['punt'], { puntAccuracy: 5 }),
  t('windproof_leg', 'Wind Kicker', 'Adjusts kicks well to swirling wind.', ['K', 'P'], ['wind'], { kickAccuracy: 4, puntAccuracy: 4 }),
  t('iron_man', 'Iron Man', 'Rarely tires, even deep into games.', 'any', ['fourthQuarter'], { stamina: 5 }),
  t('two_minute_operator', 'Two-Minute Operator', 'Thinks clearly and gets the ball out fast in hurry-up situations.', ['QB'], ['twoMinute'], { fieldVision: 4, throwRelease: 3, composure: 4 }, 1),
  t('road_warrior', 'Road Warrior', 'Unbothered by hostile crowds.', 'any', ['road'], { composure: 4, discipline: 3 }),
  t('pocket_mover', 'Pocket Mover', 'Slides and climbs the pocket to buy time.', ['QB'], ['underPressure'], { pocketPresence: 5 }),
  t('deep_threat', 'Deep Threat', 'Stacks defenders and runs past them on vertical routes.', ['WR'], ['deepPass'], { deepRoutes: 4, speed: 2 }),
  t('possession_receiver', 'Possession Receiver', 'Reliable hands and precise short routes to move the chains.', ['WR', 'TE'], ['thirdDown', 'shortPass'], { hands: 4, shortRoutes: 3 }),
  t('yac_threat', 'Yards After Catch', 'Turns short catches into big gains in space.', ['WR', 'RB', 'TE'], ['openField'], { afterCatch: 5, elusiveness: 3 }),
  t('goal_line_back', 'Goal Line Back', 'Finishes runs behind their pads in short yardage near the goal line.', ['RB', 'FB'], ['redZone'], { power: 5, ballSecurity: 3 }),
  t('workhorse', 'Workhorse', 'Gets stronger as the carries pile up.', ['RB'], ['fourthQuarter'], { stamina: 5, power: 3 }),
  t('safe_hands', 'Safe Hands', 'Protects the ball through contact.', CARRIERS, ['afterContact'], { ballSecurity: 5 }),
  t('anchor', 'Anchor', 'Absorbs bull rushes without giving ground.', OL, ['passPro'], { passBlockPower: 5 }),
  t('mirror_blocker', 'Mirror Blocker', 'Quick feet to stay square against speed rushers.', ['OT', 'OG'], ['passPro'], { footwork: 5, passBlockFinesse: 3 }),
  t('road_grader', 'Road Grader', 'Moves defenders off the ball in the run game.', [...OL, 'TE', 'FB'], ['runBlock'], { runBlock: 5 }),
  t('edge_bender', 'Edge Bender', 'Dips and bends around the corner on the rush.', ['EDGE'], ['passRush'], { finesseRush: 5 }),
  t('bull_rusher', 'Bull Rusher', 'Collapses the pocket with power.', ['EDGE', 'IDL'], ['passRush'], { powerRush: 5 }),
  t('run_stuffer', 'Run Stuffer', 'Holds the point of attack and sheds to make the stop.', ['IDL', 'LB', 'EDGE'], ['runDefense'], { gapControl: 5, blockShedding: 3 }),
  t('sure_tackler', 'Sure Tackler', 'Wraps up reliably in the open field.', ['LB', 'S', 'CB'], ['openField'], { tackling: 5 }),
  t('zone_reader', 'Zone Reader', 'Reads the quarterback and breaks on throws in zone coverage.', ['LB', 'S', 'CB'], ['zoneCoverage'], { zoneCoverage: 4, playRecognition: 3 }),
  t('red_zone_defender', 'Red Zone Defender', 'Tightens up in compressed space near the goal line.', ['LB', 'S', 'CB'], ['redZone'], { manCoverage: 3, zoneCoverage: 3, tackling: 3 }),
  t('film_study', 'Film Study', 'Recognizes tendencies and diagnoses plays early on key downs.', 'any', ['thirdDown'], { awareness: 4, playRecognition: 3 }),
  t('fast_starter', 'Fast Starter', 'Comes out locked in from the opening snap.', 'any', ['firstQuarter'], { awareness: 3, composure: 3 }),
  // Negative
  t('late_game_nerves', 'Late-Game Nerves', 'Tightens up when the fourth quarter is on the line.', 'any', ['fourthQuarter'], { composure: -5, awareness: -3 }),
  t('hesitant_under_pressure', 'Hesitant Under Pressure', 'Holds the ball too long when the pocket breaks down.', ['QB'], ['underPressure'], { throwRelease: -5, fieldVision: -3 }),
  t('fumble_prone_after_contact', 'Fumble Prone', 'Loses grip on the ball through contact.', CARRIERS, ['afterContact'], { ballSecurity: -5 }),
  t('slow_starter', 'Slow Starter', 'Needs a quarter to settle into the game.', 'any', ['firstQuarter'], { awareness: -4 }),
  t('rain_struggles', 'Struggles in Rain', 'Ball handling and footing suffer in wet conditions.', 'any', ['rain'], { hands: -4, ballSecurity: -4, kickAccuracy: -4 }),
  t('cold_struggles', 'Struggles in Cold', 'Stiff hands and legs in freezing games.', 'any', ['coldWeather'], { hands: -4, kickAccuracy: -4, speed: -2 }),
  t('drops_in_traffic', 'Drops in Traffic', 'Hears footsteps on catches over the middle.', ['WR', 'TE', 'RB'], ['shortPass'], { hands: -4, contestedCatch: -3 }),
  t('penalty_prone', 'Penalty Prone', 'Loses discipline in high-leverage moments.', 'any', ['thirdDown', 'redZone'], { discipline: -5 }),
  t('grabby_in_coverage', 'Grabby in Coverage', 'Gets handsy when beaten deep.', [...DB, 'LB'], ['deepPass'], { discipline: -5 }),
  t('jumpy_on_the_road', 'Jumpy Snap Count', 'Prone to false starts in loud stadiums.', [...OL, 'TE'], ['road'], { discipline: -5 }),
  t('shy_tackler', 'Shy Tackler', 'Avoids contact in run support.', [...DB], ['runDefense'], { tackling: -5 }),
  t('forces_throws', 'Forces Throws', 'Tries to fit deep balls into tight coverage.', ['QB'], ['deepPass'], { fieldVision: -4, composure: -2 }),
  t('heavy_feet', 'Heavy Feet', 'Struggles to recover against quick rushers.', ['OT', 'OG'], ['passPro'], { footwork: -4 }),
  t('fades_late', 'Fades Late', 'Conditioning drops off in the fourth quarter.', 'any', ['fourthQuarter'], { stamina: -5 }),
  t('overpursues', 'Overpursues', 'Runs past cutback lanes chasing the ball.', ['LB', 'S', 'EDGE'], ['runDefense'], { gapControl: -4, runRecognition: -3 }),
  t('shaky_long_kicks', 'Shaky From Distance', 'Accuracy drops on longer field goals.', ['K'], ['fieldGoal'], { kickAccuracy: -4 }),
  t('road_jitters', 'Road Jitters', 'Rattled by hostile crowds.', 'any', ['road'], { composure: -4 }),
  t('wind_struggles', 'Struggles in Wind', 'Has trouble adjusting kicks in strong wind.', ['K', 'P'], ['wind'], { kickAccuracy: -5, puntAccuracy: -5 }),
];

export const TRAITS_BY_ID: ReadonlyMap<string, Trait> = new Map(TRAITS.map(x => [x.id, x]));

/** Pairs a player never holds together. */
export const TRAIT_CONFLICTS: readonly [string, string][] = [
  ['iron_man', 'fades_late'], ['cold_weather', 'cold_struggles'], ['road_warrior', 'road_jitters'], ['road_warrior', 'jumpy_on_the_road'],
  ['fast_starter', 'slow_starter'], ['safe_hands', 'fumble_prone_after_contact'], ['windproof_leg', 'wind_struggles'],
  ['big_leg', 'shaky_long_kicks'], ['clutch_kicker', 'late_game_nerves'], ['pocket_mover', 'hesitant_under_pressure'],
  ['workhorse', 'fades_late'], ['sure_tackler', 'shy_tackler'], ['run_stuffer', 'overpursues'], ['mirror_blocker', 'heavy_feet'],
  ['possession_receiver', 'drops_in_traffic'], ['two_minute_operator', 'late_game_nerves'], ['hot_weather', 'fades_late'],
];
