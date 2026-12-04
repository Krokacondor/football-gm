import type { League } from '@fgm/people';

/** Named team tweaks for paired calibration runs (workers receive a name, never a function). Task 3 adds the entries. */
export const TWEAKS: Record<string, (L: League) => League> = {};
export function applyTweak(L: League, id: string | undefined): League {
  if (!id) return L;
  const f = TWEAKS[id]; if (!f) throw new Error(`unknown tweak ${id}`);
  return f(L);
}
