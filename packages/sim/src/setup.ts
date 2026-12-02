import { ballSystem } from './ball.js';
import { passBlock } from './brains/blocking.js';
import { manCover, prepareCoverage, robber, zoneCover } from './brains/coverage.js';
import { qbPass } from './brains/qb.js';
import { prepareRoutes, routeRunner } from './brains/routes.js';
import { passRush } from './brains/rush.js';
import { addBlock, type World } from './engine.js';
import type { Alignment } from './playbook/align.js';
import type { CoverAssignment } from './rules/coverage.js';
import { protectionRules } from './rules/protection.js';

const OL = ['LT', 'LG', 'C', 'RG', 'RT'];

/** Wire a world at alignment into a live play: coverage, protection or run blocking, brains, ball. */
export function setupPlay(w: World): void {
  const play = w.play!;
  prepareCoverage(w);
  const cover = w.shared.cover as Record<string, CoverAssignment>;
  const formation = (w.shared.formationUnder as boolean | undefined) ?? (w.byId.get('O:QB')!.x > -2);
  w.shared.snapTime = formation ? 0.2 : 0.45;
  w.ball = { mode: 'snap', x: w.byId.get('O:C')!.x + 0.4, y: w.losY, z: 0.5, holder: null };
  for (const d of w.actors.filter(a => a.side === 'D')) {
    const c = cover[d.slot];
    w.brains.set(d.id, c?.kind === 'rush' ? passRush : c?.kind === 'man' ? manCover : c?.kind === 'zone' ? zoneCover : robber);
  }
  if (play.kind === 'pass') {
    const rushers = Object.entries(cover).filter(([, c]) => c.kind === 'rush').map(([s]) => s);
    const blocks = protectionRules(play, w.shared.offAlign as Alignment[], w.shared.defAlign as Alignment[], rushers);
    for (const b of blocks) addBlock(w, b);
    for (const o of w.actors.filter(a => a.side === 'O')) {
      if (o.slot === 'QB') w.brains.set(o.id, qbPass);
      else if (OL.includes(o.slot) || blocks.some(b => b.blocker === o.slot)) w.brains.set(o.id, passBlock);
      else if (play.routes?.[o.slot]) w.brains.set(o.id, routeRunner);
      else w.brains.set(o.id, passBlock);
    }
    if (w.shared.routesSuppressed === undefined) { const keep = { ...(play.routes ?? {}) }; for (const b of blocks) delete keep[b.blocker]; w.play = { ...play, routes: keep }; }
    prepareRoutes(w);
  }
  w.systems.push(ballSystem);
}
