import { createRng } from '@fgm/core';
import type { Coach } from '@fgm/people';
import { frontOf } from '../playbook/core.js';
import type { Library } from '../playbook/schema.js';
import { DEF_SITUATIONS, OFF_SITUATIONS, personnelAnswer } from '../playbook/situations.js';
import { defenseTaste, offenseTaste, tasteScore } from './taste.js';

/** A coordinator's book: the plays they own (the weekly game plan is drawn from these). */
export interface Playbook { side: 'offense' | 'defense'; coachId: string; playIds: string[] }
export const BOOK_CAP = { offense: 300, defense: 150 } as const;
export const BOOK_MIN = { offense: { perSituation: 8, goalLine: 4, personnelGroups: 3, perGroup: 10 }, defense: { perSituation: 6, perAnswer: 10 } } as const;

/** The book size a coordinator keeps: flexible coaches carry more. */
export const bookSize = (c: Coach, side: 'offense' | 'defense'): number =>
  Math.min(BOOK_CAP[side], side === 'offense' ? 220 + Math.round(0.8 * c.personality.flexibility) : 110 + Math.round(0.4 * c.personality.flexibility));

/** Plays this coordinator may carry (a defense only uses fronts of its own scheme or 'any'). */
export function eligible(c: Coach, side: 'offense' | 'defense', lib: Library): string[] {
  if (side === 'offense') return lib.offense.map(p => p.id);
  return lib.defense.filter(d => { const s = frontOf(lib, d).scheme; return s === 'any' || s === c.defensiveFront; }).map(d => d.id);
}

/** Every requirement a book must meet, as (name, play predicate, minimum count). */
export function bookRequirements(side: 'offense' | 'defense', lib: Library): { name: string; ok: (id: string) => boolean; min: number }[] {
  if (side === 'offense') {
    const by = new Map(lib.offense.map(p => [p.id, p]));
    return [
      ...OFF_SITUATIONS.map(s => ({ name: s, ok: (id: string) => by.get(id)?.fits?.includes(s) ?? false, min: BOOK_MIN.offense.perSituation })),
      { name: 'goalLine runs', ok: (id: string) => { const p = by.get(id); return !!p && p.kind === 'run' && (p.fits?.includes('goalLine') ?? false); }, min: BOOK_MIN.offense.goalLine },
    ];
  }
  const by = new Map(lib.defense.map(d => [d.id, d]));
  return [
    ...DEF_SITUATIONS.map(s => ({ name: s, ok: (id: string) => by.get(id)?.fits?.includes(s) ?? false, min: BOOK_MIN.defense.perSituation })),
    ...(['heavy', 'regular', 'light'] as const).map(a => ({ name: `answer ${a}`, ok: (id: string) => { const d = by.get(id); return !!d && personnelAnswer(frontOf(lib, d)).includes(a); }, min: BOOK_MIN.defense.perAnswer })),
  ];
}

/** Score every eligible play by the coordinator's tastes (plus seeded noise), cover every requirement, then fill by score. */
export function generatePlaybook(c: Coach, side: 'offense' | 'defense', lib: Library): Playbook {
  const rng = createRng(0).fork(`book:${c.id}:${side}`), taste = side === 'offense' ? offenseTaste(c) : defenseTaste(c);
  const plays = side === 'offense' ? new Map(lib.offense.map(p => [p.id, p])) : new Map(lib.defense.map(d => [d.id, d]));
  const ranked = eligible(c, side, lib).map(id => ({ id, s: tasteScore(plays.get(id)!, taste, lib) + rng.normal(0, 0.3) })).sort((a, b) => b.s - a.s || a.id.localeCompare(b.id)).map(x => x.id);
  return { side, coachId: c.id, playIds: fillBook(ranked, side, lib, bookSize(c, side), []) };
}

/** Keep `keep` (in order), then cover every requirement from `ranked`, then fill from `ranked` up to `size`. */
export function fillBook(ranked: string[], side: 'offense' | 'defense', lib: Library, size: number, keep: string[]): string[] {
  const book: string[] = [], have = new Set<string>();
  const add = (id: string) => { if (!have.has(id) && book.length < BOOK_CAP[side]) { have.add(id); book.push(id); } };
  for (const id of keep) add(id);
  const reqs = bookRequirements(side, lib);
  if (side === 'offense') {
    // Personnel: the three groups this coordinator likes most (by rank within the book size) each get at least perGroup plays.
    const by = new Map(lib.offense.map(p => [p.id, p])), count = new Map<string, number>();
    for (const id of ranked.slice(0, size)) { const g = by.get(id)!.personnel!; count.set(g, (count.get(g) ?? 0) + 1); }
    for (const g of [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, BOOK_MIN.offense.personnelGroups).map(x => x[0]))
      reqs.push({ name: `personnel ${g}`, ok: (id: string) => by.get(id)?.personnel === g, min: BOOK_MIN.offense.perGroup });
  }
  for (const r of reqs) for (const id of ranked) { if (book.filter(r.ok).length >= r.min) break; if (r.ok(id)) add(id); }
  for (const id of ranked) { if (book.length >= size) break; add(id); }
  return book;
}

export function validatePlaybook(b: Playbook, lib: Library): string[] {
  const errs: string[] = [], known = new Set((b.side === 'offense' ? lib.offense : lib.defense).map(p => p.id));
  if (b.playIds.length > BOOK_CAP[b.side]) errs.push(`${b.side} book over cap: ${b.playIds.length} > ${BOOK_CAP[b.side]}`);
  if (new Set(b.playIds).size !== b.playIds.length) errs.push('duplicate plays in book');
  for (const id of b.playIds) if (!known.has(id)) errs.push(`unknown ${b.side} play ${id}`);
  for (const r of bookRequirements(b.side, lib)) { const n = b.playIds.filter(r.ok).length; if (n < r.min) errs.push(`gap: ${r.name} has ${n} < ${r.min}`); }
  if (b.side === 'offense') {
    const by = new Map(lib.offense.map(p => [p.id, p])), count = new Map<string, number>();
    for (const id of b.playIds) { const g = by.get(id)?.personnel; if (g) count.set(g, (count.get(g) ?? 0) + 1); }
    const deep = [...count.values()].filter(n => n >= BOOK_MIN.offense.perGroup).length;
    if (deep < BOOK_MIN.offense.personnelGroups) errs.push(`gap: only ${deep} personnel groups with ${BOOK_MIN.offense.perGroup}+ plays`);
  }
  return errs;
}
