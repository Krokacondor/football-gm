import { RATING_KEYS, type Position, type Ratings } from '@fgm/core';
import type { Player } from '@fgm/people';
import { makeActor, type Actor, type Side } from './actors.js';

/** Test helper: a player with every rating at `base` plus overrides. */
export function fakePlayer(over: Partial<Ratings> = {}, traits: string[] = [], pos: Position = 'WR', base = 60, id = 'p1'): Player {
  const ratings = Object.fromEntries(RATING_KEYS.map(k => [k, base])) as Ratings;
  Object.assign(ratings, over);
  return { id, firstName: 'Test', lastName: id, gender: 'woman', age: 25, heightIn: 72, weightLb: 200, college: 'X', experience: 3, throwsLeft: false,
    position: pos, secondary: [], ratings, potential: 70, morale: 50, condition: 100,
    personality: { ambition: 50, loyalty: 50, greed: 50, workEthic: 50, temperament: 50, leadership: 50, adaptability: 50, confidence: 50 }, traits };
}
export function actorWith(over: Partial<Ratings>, traits: string[] = [], o: { fatigue?: number; morale?: number; side?: Side; slot?: string; pos?: Position; x?: number; y?: number; base?: number } = {}): Actor {
  const p = fakePlayer(over, traits, o.pos ?? 'WR', o.base ?? 60, o.slot ?? 'p1');
  p.morale = o.morale ?? 50;
  return makeActor(p, o.side ?? 'O', o.slot ?? 'X', o.x ?? 0, o.y ?? 0, o.fatigue ?? 0);
}
