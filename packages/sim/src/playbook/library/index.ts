import type { Library } from '../schema.js';
import { buildOffense } from './build.js';
import { buildDefense, CALL_TEMPLATES } from './calls.js';
import { FORMATIONS } from './formations.js';
import { FRONTS } from './fronts.js';
import { PASS_CONCEPTS } from './pass.js';
import { RUN_CONCEPTS } from './run.js';

/** The plan C library: ~450 offensive plays composed from formations × concepts. ~250 defensive calls from fronts × call templates. */
export const LIBRARY: Library = {
  formations: FORMATIONS,
  offense: buildOffense(FORMATIONS, PASS_CONCEPTS, RUN_CONCEPTS),
  fronts: FRONTS,
  defense: buildDefense(FRONTS, CALL_TEMPLATES),
};
