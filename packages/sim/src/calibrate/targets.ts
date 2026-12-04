/**
 * Calibration targets (spec §13), verified against the NFL 2024 and 2025 regular seasons from nflverse
 * (github.com/nflverse/nflverse-data releases stats_team, stats_player, pbp; nfldata/data/games.csv). Percent values are percents.
 * Locked: a band changes only by a ledgered ruling that cites a measured NFL figure.
 */
export type TargetId = 'points' | 'plays' | 'compPct' | 'ypa' | 'sacks' | 'intPct' | 'ypc' | 'runs20' | 'passes20' | 'fumblesLost'
  | 'thirdDown' | 'fourthTries' | 'fgPct' | 'fga' | 'penalties' | 'homeWin';
export type DistributionId = 'totalMedian' | 'totalsUnder30' | 'totals60' | 'marginMedian' | 'blowouts' | 'oneScore' | 'overtime'
  | 'sackPerDropback' | 'scramblePerDropback' | 'stuffRate' | 'drives' | 'thirdDistance' | 'fourthLong' | 'shareWR' | 'shareTE' | 'shareRB'
  | 'fg40' | 'fg50' | 'krFumble';
export type LeaderId = 'passYards' | 'passTds' | 'rushYards' | 'recYards' | 'receptions' | 'sacks' | 'interceptions';
export interface Target<I extends string = string> { id: I; label: string; band: [number, number]; nfl: { y2024?: number; y2025: number }; definition: string }

const t = <I extends string>(id: I, label: string, band: [number, number], y2025: number, y2024: number | undefined, definition: string): Target<I> =>
  ({ id, label, band, nfl: y2024 === undefined ? { y2025 } : { y2024, y2025 }, definition });

/** Per team per game (homeWin: per game). */
export const TARGETS: readonly Target<TargetId>[] = [
  t('points', 'Points', [20, 25], 23.0, 22.9, 'points scored per team game'),
  t('plays', 'Offensive plays', [57, 64], 60.6, undefined, 'passes, runs, sacks and scrambles; no kneels, spikes or snaps wiped out by an accepted foul'),
  t('compPct', 'Completion %', [62, 67], 64.3, 65.3, 'completions ÷ attempts (throwaways are attempts, sacks are not)'),
  t('ypa', 'Yards per attempt', [6.6, 7.4], 7.02, 7.13, 'gross passing yards ÷ attempts'),
  t('sacks', 'Sacks', [2.0, 2.8], 2.37, 2.42, 'sacks taken per team game'),
  t('intPct', 'Interception %', [1.9, 2.7], 2.18, 2.17, 'interceptions ÷ attempts'),
  t('ypc', 'Yards per carry', [4.1, 4.7], 4.36, 4.44, 'rushing yards ÷ carries (scrambles are carries)'),
  t('runs20', 'Runs of 20+ (% of carries)', [1.8, 3.2], 2.3, 2.5, 'carries of 20+ yards ÷ carries'),
  t('passes20', 'Passes of 20+ (% of attempts)', [7, 10], 8.9, 8.9, 'completions of 20+ yards ÷ attempts'),
  t('fumblesLost', 'Fumbles lost', [0.3, 0.7], 0.46, 0.50, 'turnovers minus interceptions thrown, per team game'),
  t('thirdDown', 'Third-down rate %', [36, 42], 39.8, undefined, '3rd-down plays reaching the marker or scoring ÷ 3rd-down plays'),
  t('fourthTries', 'Fourth-down tries', [1.1, 1.9], 1.62, undefined, 'scrimmage plays on 4th down per team game'),
  t('fgPct', 'Field goal %', [82, 89], 85.6, 84.0, 'field goals made ÷ attempted'),
  t('fga', 'Field goal attempts', [1.6, 2.4], 2.00, 2.05, 'field goal attempts per team game'),
  t('penalties', 'Accepted penalties', [5, 7], 6.37, 6.44, 'accepted flags against the team per game'),
  t('homeWin', 'Home win %', [52, 57], 53.8, 52.4, 'home wins ÷ decided games'),
];

export const DISTRIBUTIONS: readonly Target<DistributionId>[] = [
  t('totalMedian', 'Combined points, median', [41, 50], 45, 45.5, 'median of both teams’ points'),
  t('totalsUnder30', 'Games under 30 combined %', [6, 16], 11.4, 9.2, 'games with combined points under 30'),
  t('totals60', 'Games of 60+ combined %', [9, 22], 16.5, 13.2, 'games with combined points of 60 or more'),
  t('marginMedian', 'Margin, median', [6, 10], 8, 7, 'median absolute final margin'),
  t('blowouts', 'Margin of 21+ %', [12, 25], 18.0, 18.4, 'games decided by 21 or more'),
  t('oneScore', 'Margin of 8 or less %', [46, 62], 53.3, 55.9, 'games decided by 8 or less (ties included)'),
  t('overtime', 'Overtime %', [3, 9], 5.5, 5.5, 'games reaching overtime'),
  t('sackPerDropback', 'Sacks per dropback %', [5.5, 8], 6.5, undefined, 'sacks ÷ dropbacks'),
  t('scramblePerDropback', 'Scrambles per dropback %', [4, 7.5], 5.5, undefined, 'scrambles ÷ dropbacks'),
  t('stuffRate', 'Runs stuffed %', [15, 22], 18.0, undefined, 'designed runs for 0 yards or less ÷ designed runs'),
  t('drives', 'Drives per team', [9.8, 11.5], 10.5, undefined, 'offensive drives per team game'),
  t('thirdDistance', 'Median 3rd-down distance', [5, 7], 6, undefined, 'median yards to go on 3rd-down plays'),
  t('fourthLong', '4th-down tries at 7+ yd per team', [0, 0.45], 0.25, undefined, '4th-down plays needing 7 or more, per team game'),
  t('shareWR', 'Target share WR %', [54, 64], 57.7, 60.1, 'targets to wide receivers ÷ targets'),
  t('shareTE', 'Target share TE %', [18, 27], 23.9, 22.4, 'targets to tight ends ÷ targets'),
  t('shareRB', 'Target share RB %', [14, 22], 18.0, 17.5, 'targets to running backs and fullbacks ÷ targets'),
  t('fg40', 'FG % from 40–49', [76, 92], 87, 79, 'made ÷ attempted from 40–49 yards'),
  t('fg50', 'FG % from 50+', [62, 80], 72, 73, 'made ÷ attempted from 50 yards or more'),
  t('krFumble', 'Kick returns lost by fumble %', [0, 1.5], 0.67, undefined, 'kickoff returns lost to the kicking team ÷ kickoff returns'),
];

/** Mean over simulated 17-game seasons of a 32-team league's leader. */
export const LEADERS: readonly Target<LeaderId>[] = [
  t('passYards', 'Passing yards leader', [4300, 5300], 4707, 4918, 'season passing yards, league leader'),
  t('passTds', 'Passing TD leader', [32, 50], 46, 43, 'season passing touchdowns, league leader'),
  t('rushYards', 'Rushing yards leader', [1450, 2100], 1621, 2005, 'season rushing yards, league leader'),
  t('recYards', 'Receiving yards leader', [1450, 1950], 1793, 1708, 'season receiving yards, league leader'),
  t('receptions', 'Receptions leader', [110, 145], 129, 127, 'season receptions, league leader'),
  t('sacks', 'Sacks leader', [14, 24], 23, 17, 'season sacks, league leader'),
  t('interceptions', 'Interceptions leader', [6, 11], 7, 9, 'season interceptions, league leader'),
];

/** NFL 2025 flags per team game by foul (all flags; the report compares accepted ones). */
export const NFL_FOULS_PER_TEAM: Readonly<Record<string, number>> = {
  holdingO: 1.24, falseStart: 1.21, dpi: 0.51, holdingD: 0.33, delay: 0.32, unnecessaryRoughness: 0.32, offside: 0.26,
  illegalFormation: 0.2, illegalContact: 0.17, faceMask: 0.17, roughing: 0.17, neutralZone: 0.14,
};
