import { CORE_LIBRARY } from '../core.js';
import type { Library } from '../schema.js';
import { buildOffense } from './build.js';
import { FORMATIONS } from './formations.js';
import { FRONTS } from './fronts.js';
import { PASS_CONCEPTS } from './pass.js';
import { RUN_CONCEPTS } from './run.js';

/** The plan C library: ~450 offensive plays composed from formations × concepts. Defense is added in Task 9 (core calls until then). */
export const LIBRARY: Library = {
  formations: FORMATIONS,
  offense: buildOffense(FORMATIONS, PASS_CONCEPTS, RUN_CONCEPTS),
  fronts: FRONTS,
  defense: CORE_LIBRARY.defense,
};
