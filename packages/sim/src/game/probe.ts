import type { GameRecord } from './game.js';

/** Per-game pre-snap, injury and adjustment rates over a set of games (the lab's `stats --games` and the D2 sanity probe). */
export interface D2Stats {
  games: number; snaps: number; injuries: number; motion: number; illegalMotion: number; disguise: number; audibles: number;
  defChecks: number; alerts: number; alertsCorrect: number; adjustments: number;
}
export function d2Stats(gs: GameRecord[]): D2Stats {
  const snaps = gs.flatMap(g => g.plays.filter(p => p.phase === 'scrimmage' && p.actors.length > 0)), n = Math.max(1, snaps.length), per = Math.max(1, gs.length);
  const share = (f: (p: (typeof snaps)[number]) => boolean) => snaps.filter(f).length / n, alerts = snaps.filter(p => p.presnap?.alert);
  return {
    games: gs.length, snaps: snaps.length,
    injuries: gs.reduce((a, g) => a + g.injuries.length, 0) / per,
    motion: share(p => p.presnap?.motion !== undefined),
    illegalMotion: gs.reduce((a, g) => a + g.plays.filter(p => p.flags.some(f => f.foul === 'illegalMotion' || f.foul === 'illegalShift')).length, 0) / per,
    disguise: share(p => !!p.presnap?.disguised), audibles: share(p => !!p.presnap?.audible), defChecks: share(p => !!p.presnap?.defCheck),
    alerts: alerts.length / n, alertsCorrect: alerts.length ? alerts.filter(p => p.presnap!.alert!.correct).length / alerts.length : 0,
    adjustments: gs.reduce((a, g) => a + g.decisions.filter(d => d.kind === 'adjustment').length, 0) / per,
  };
}
