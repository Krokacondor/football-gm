import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { generateLeague, type League } from '@fgm/people';
import { DOME_WEATHER, runSeason, simulateGame, type GameRecord, type Lean, type Weather } from '@fgm/sim';

/** Forced conditions for `--weather` (otherwise the home site's climate decides). */
const WEATHER: Record<string, Weather> = {
  dome: DOME_WEATHER,
  clear: { roof: 'open', tempF: 65, windMph: 4, windAngle: 0.6, sky: 'clear', intensity: 0 },
  rain: { roof: 'open', tempF: 50, windMph: 10, windAngle: 0.6, sky: 'rain', intensity: 0.7 },
  snow: { roof: 'open', tempF: 28, windMph: 12, windAngle: 0.6, sky: 'snow', intensity: 0.8 },
  wind: { roof: 'open', tempF: 55, windMph: 25, windAngle: 0.6, sky: 'cloudy', intensity: 0 },
};

const byAbbr = (L: League, a: string | undefined, fallback: number) => {
  if (!a) return L.teams[fallback].id;
  const t = L.teams.find(t => t.abbreviation === a.toUpperCase() || t.id === a);
  if (!t) throw new Error(`No team ${a}`);
  return t.id;
};
const lean = (v: string | undefined): Lean => (v === 'run' || v === 'pass' ? v : null);

function boxScore(g: GameRecord): string {
  const h = g.home, a = g.away, rows: string[] = [];
  rows.push(`${a.city} ${a.nickname} ${g.final.away}, ${h.city} ${h.nickname} ${g.final.home} — ${g.plays.length} records`);
  rows.push(`            ${a.abbreviation.padStart(6)} ${h.abbreviation.padStart(6)}`);
  for (const k of ['plays', 'yards', 'passYards', 'rushYards', 'firstDowns', 'turnovers', 'penalties', 'penaltyYards'] as const)
    rows.push(`  ${k.padEnd(12)}${String(g.box.away[k]).padStart(6)} ${String(g.box.home[k]).padStart(6)}`);
  const lines = (title: string, m: GameRecord['box']['passing'], f: (l: GameRecord['box']['passing'][string]) => string) => {
    rows.push(title);
    for (const l of Object.values(m).sort((x, y) => y.yds - x.yds).slice(0, 6)) rows.push(`  ${(l.side === 'home' ? h : a).abbreviation} ${l.name.padEnd(22)} ${f(l)}`);
  };
  lines('Passing', g.box.passing, l => `${l.comp}/${l.att} ${l.yds} yd ${l.td} TD ${l.int} INT`);
  lines('Rushing', g.box.rushing, l => `${l.car} car ${l.yds} yd ${l.td} TD`);
  lines('Receiving', g.box.receiving, l => `${l.rec} rec ${l.yds} yd ${l.td} TD`);
  return rows.join('\n');
}

export function gameCommand(flag: (n: string) => string | undefined): void {
  const league = generateLeague(Number(flag('league-seed') ?? 7), 16);
  const homeId = byAbbr(league, flag('home'), 0), awayId = byAbbr(league, flag('away'), 1);
  const out = flag('out') ?? 'packages/viewer/public/recordings/game.json';
  const wx = flag('weather');
  if (wx && !WEATHER[wx]) throw new Error(`--weather must be one of ${Object.keys(WEATHER).join('|')}`);
  const g = simulateGame({ league, homeId, awayId, seed: Number(flag('seed') ?? 7), lean: { home: lean(flag('lean-home')), away: lean(flag('lean-away')) },
    weather: wx ? WEATHER[wx] : undefined, preseason: process.argv.includes('--preseason') });
  const w = g.weather;
  console.log(`${g.site.city}${g.site.state ? `, ${g.site.state}` : ''}, ${g.site.country} · ${w.roof === 'dome' ? 'dome' : `${Math.round(w.tempF)}°F, ${w.sky}${w.intensity ? ` ${w.intensity.toFixed(1)}` : ''}, wind ${Math.round(w.windMph)} mph`}`);
  for (const i of g.injuries) console.log(`  injury: ${i.name} (${(i.side === 'home' ? g.home : g.away).abbreviation}) ${i.part}, ${i.severity.kind}${i.severity.kind === 'weeks' ? ` ${i.severity.weeks}` : ''}`);
  console.log(boxScore(g));
  console.log('Decisions');
  for (const d of g.decisions) console.log(`  ${(d.side === 'home' ? g.home : g.away).abbreviation} ${d.kind.padEnd(10)} ${d.note}`);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(g));
  console.error(`Wrote ${out}`);
}

export async function seasonCommand(flag: (n: string) => string | undefined): Promise<void> {
  const league = generateLeague(Number(flag('league-seed') ?? 7), 16), abbr = (id: string) => league.teams.find(t => t.id === id)!.abbreviation;
  try {
    const r = await runSeason({
      league, weeks: Number(flag('weeks') ?? 3), seed: Number(flag('seed') ?? 7),
      onGame: (g, week) => console.log(`Week ${week}: ${g.away.abbreviation} ${g.final.away} @ ${g.home.abbreviation} ${g.final.home}`),
    });
    console.log('Book changes');
    for (const c of r.changes) {
      const t = league.teams.find(t => Object.values(t.coachIds).includes(c.coachId));
      console.log(`  wk ${c.week} ${t ? t.abbreviation : c.coachId}: +${c.added.join(',') || '-'} -${c.dropped.join(',') || '-'} — ${c.reasons.join('; ')}`);
    }
    console.log('Standings');
    for (const s of [...r.records].sort((x, y) => y.w - x.w || (y.pf - y.pa) - (x.pf - x.pa))) console.log(`  ${abbr(s.teamId).padEnd(4)} ${s.w}-${s.l}${s.t ? `-${s.t}` : ''}  ${s.pf}-${s.pa}`);
  } catch (e) {
    console.error(e); process.exit(1);
  }
}
