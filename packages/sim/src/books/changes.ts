import { createRng } from '@fgm/core';
import type { Coach, Team } from '@fgm/people';
import type { DefenseCall, Library, OffensePlay } from '../playbook/schema.js';
import { rosterFit, type RosterFit } from './fit.js';
import { rosterTerm } from './gameplan.js';
import { BOOK_CAP, eligible, validatePlaybook, type Playbook } from './playbook.js';
import type { UsageSummary } from './opponent.js';
import { coachKey, defenseTaste, offenseTaste, tasteScore } from './taste.js';

/** A logged playbook change, with one plain sentence per added or dropped play. */
export interface PlaybookChange { coachId: string; phase: 'offseason' | 'inSeason'; season: number; week: number | null; added: string[]; dropped: string[]; reasons: string[] }
type In = { book: Playbook; coach: Coach; team: Team; usage: UsageSummary; lib: Library; season: number };

function context(i: In) {
  const side = i.book.side, lib = i.lib;
  const byId = new Map<string, OffensePlay | DefenseCall>(side === 'offense' ? lib.offense.map(p => [p.id, p]) : lib.defense.map(d => [d.id, d]));
  const taste = side === 'offense' ? offenseTaste(i.coach) : defenseTaste(i.coach), fit = side === 'offense' ? rosterFit(i.team) : null;
  const value = (id: string) => { const p = byId.get(id)!; return tasteScore(p, taste, lib) + (fit ? rosterTerm(p, fit) : 0); };
  return { side, byId, fit, value };
}
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 'es'}`;
function whyAdded(p: OffensePlay | DefenseCall, fit: RosterFit | null): string {
  if ('formationId' in p && fit) {
    if (p.kind === 'run' && fit.olRun >= 0.6) return 'suits the line\'s run blocking';
    if (p.kind === 'pass' && p.family !== 'screen' && fit.olPass >= 0.6) return 'suits the line\'s pass protection';
    if (p.personnel && fit.personnel[p.personnel] >= 0.6) return `fits the players in ${p.personnel} personnel`;
    return 'gives the staff a look it wants to try';
  }
  return (p as DefenseCall).family === 'pressure' ? 'adds a pressure the staff wants to try' : 'adds a coverage the staff wants to try';
}
/** Swap `out` for `inn` if the book stays valid (and under the cap). */
function trySwap(b: Playbook, lib: Library, out: string | null, inn: string | null): Playbook | null {
  const ids = b.playIds.filter(x => x !== out); if (inn) ids.push(inn);
  const nb = { ...b, playIds: ids };
  return ids.length <= BOOK_CAP[b.side] && validatePlaybook(nb, lib).length === 0 ? nb : null;
}

/** In season: drop plays the staff sees failing, replace each with the best-fitting play not in the book; flexible staffs change more (max 5 a week). */
export function weeklyPlaybookUpdate(i: In & { week: number }): { book: Playbook; change: PlaybookChange | null } {
  const { byId, fit, value } = context(i), rng = createRng(0).fork(`change:${coachKey(i.coach)}:${i.book.side}:${i.season}:${i.week}`);
  let budget = Math.min(5, Math.max(0, Math.round(5 * i.coach.personality.flexibility / 100)));
  const sd = 0.15 * (1 - i.coach.ratings.adjustments / 100);
  const drops = i.book.playIds.filter(id => (i.usage[id]?.calls ?? 0) >= 4).map(id => ({ id, seen: i.usage[id].successes / i.usage[id].calls + rng.normal(0, sd) }))
    .filter(x => x.seen < 0.3).sort((a, b) => a.seen - b.seen || a.id.localeCompare(b.id));
  const inBook = new Set(i.book.playIds);
  const adds = eligible(i.coach, i.book.side, i.lib).filter(id => !inBook.has(id)).map(id => ({ id, v: value(id) })).sort((a, b) => b.v - a.v || a.id.localeCompare(b.id)).map(x => x.id);
  let book = i.book; const change: PlaybookChange = { coachId: i.coach.id, phase: 'inSeason', season: i.season, week: i.week, added: [], dropped: [], reasons: [] };
  for (const d of drops) {
    if (budget <= 0) break;
    const u = i.usage[d.id], out = byId.get(d.id)!;
    // Prefer a replacement of the same family so the book keeps its shape.
    const same = adds.filter(a => !change.added.includes(a)).sort((a, b) => Number((byId.get(b) as OffensePlay).family === (out as OffensePlay).family) - Number((byId.get(a) as OffensePlay).family === (out as OffensePlay).family));
    const repl = budget >= 2 ? same.find(a => trySwap(book, i.lib, d.id, a)) : undefined;
    const nb = repl ? trySwap(book, i.lib, d.id, repl) : trySwap(book, i.lib, d.id, null);
    if (!nb) continue;
    book = nb; budget -= repl ? 2 : 1;
    change.dropped.push(d.id); change.reasons.push(`Dropped ${out.name}: ${plural(u.successes, 'success')} in ${u.calls} calls.`);
    if (repl) { change.added.push(repl); change.reasons.push(`Added ${byId.get(repl)!.name}: ${whyAdded(byId.get(repl)!, fit)}.`); }
  }
  return change.dropped.length || change.added.length ? { book, change } : { book: i.book, change: null };
}

/** Offseason: replace up to half the book (scaled by flexibility) — the weakest plays by taste, roster fit and results, for better-fitting library plays. */
export function offseasonRebuild(i: In): { book: Playbook; change: PlaybookChange } {
  const { byId, fit, value } = context(i);
  const results = (id: string) => { const u = i.usage[id]; return u && u.calls > 0 ? (u.successes / u.calls - 0.45) * Math.min(1, u.calls / 6) * 2 : 0; };
  const max = Math.floor(Math.floor(i.book.playIds.length / 2) * (0.3 + 0.7 * i.coach.personality.flexibility / 100));
  const worst = i.book.playIds.map(id => ({ id, v: value(id) + results(id) })).sort((a, b) => a.v - b.v || a.id.localeCompare(b.id));
  const inBook = new Set(i.book.playIds);
  const best = eligible(i.coach, i.book.side, i.lib).filter(id => !inBook.has(id)).map(id => ({ id, v: value(id) })).sort((a, b) => b.v - a.v || a.id.localeCompare(b.id));
  let book = i.book, bi = 0; const change: PlaybookChange = { coachId: i.coach.id, phase: 'offseason', season: i.season, week: null, added: [], dropped: [], reasons: [] };
  for (const w of worst) {
    if (change.dropped.length >= max || bi >= best.length || best[bi].v <= w.v) break;
    let done = false;
    for (let k = bi; k < Math.min(best.length, bi + 8) && !done; k++) {
      const nb = trySwap(book, i.lib, w.id, best[k].id);
      if (nb) { book = nb; done = true; const add = best.splice(k, 1)[0].id;
        change.dropped.push(w.id); change.reasons.push(`Dropped ${byId.get(w.id)!.name}: no longer fits what this staff wants to run.`);
        change.added.push(add); change.reasons.push(`Added ${byId.get(add)!.name}: ${whyAdded(byId.get(add)!, fit)}.`); }
    }
  }
  return { book, change };
}
