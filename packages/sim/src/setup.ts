import { ballSystem, looseBallSystem } from './ball.js';
import { go } from './brains/common.js';
import { passBlock, runBlock } from './brains/blocking.js';
import { carrier, fakeBack, lbFit, pitchSystem, qbHandoff, rbToMesh } from './brains/carrier.js';
import { attemptTackles, whistleSystem } from './contact.js';
import { runBlockRules } from './rules/runblock.js';
import { manCover, prepareCoverage, readFake, robber, spy, zoneCover } from './brains/coverage.js';
import { qbPass } from './brains/qb.js';
import { qbScreen, screenBlock } from './brains/screen.js';
import { prepareRoutes, routeRunner } from './brains/routes.js';
import { passRush, runFit } from './brains/rush.js';
import { addBlock, type World } from './engine.js';
import { FAKE_AIM } from './playbook/schema.js';
import type { Alignment } from './playbook/align.js';
import type { CoverAssignment } from './rules/coverage.js';
import { protectionRules } from './rules/protection.js';

const OL = ['LT', 'LG', 'C', 'RG', 'RT'];

/** Wire a world at alignment into a live play: coverage, protection or run blocking, brains, ball. */
export function setupPlay(w: World): void {
  const play = w.play!;
  if (play.playAction) {
    const fa = FAKE_AIM[play.playAction.fake] * (w.shared.flip ? -1 : 1);
    w.shared.fakeAim = fa; w.shared.fakeSign = Math.sign(fa) || 1;
  }
  prepareCoverage(w);
  const cover = w.shared.cover as Record<string, CoverAssignment>;
  const formation = (w.shared.formationUnder as boolean | undefined) ?? (w.byId.get('O:QB')!.x > -2);
  w.shared.snapTime = formation ? 0.2 : 0.45;
  w.ball = { mode: 'snap', x: w.byId.get('O:C')!.x + 0.4, y: w.losY, z: 0.5, holder: null };
  const front = w.shared.front as { slots: { slot: string; role: string }[] };
  const roleOf = (slot: string) => front.slots.find(s => s.slot === slot)?.role;
  // The home rush gets off on the snap a beat sooner when the visitors can't hear their own cadence.
  const crowd = (w.shared.crowd as number | undefined) ?? 0;
  for (const d of w.actors.filter(a => a.side === 'D')) {
    if (crowd > 0) d.mem.getOff = 0.12 - 0.04 * crowd;
    const c = cover[d.slot];
    if (play.kind === 'run' && c?.kind === 'rush') w.brains.set(d.id, runFit);
    else if (play.kind === 'run' && (roleOf(d.slot) === 'LB' || roleOf(d.slot) === 'EDGE')) w.brains.set(d.id, lbFit);
    else w.brains.set(d.id, c?.kind === 'rush' ? passRush : c?.kind === 'man' ? manCover : c?.kind === 'zone' ? zoneCover : c?.kind === 'spy' ? spy : robber);
  }
  w.carrierBrain = carrier;
  if (play.kind === 'pass') {
    // A blitzer the protection call missed is nobody's assignment: he comes free.
    const miss = (w.shared.presnap as { protectionMiss?: string | null } | undefined)?.protectionMiss;
    const rushers = Object.entries(cover).filter(([, c]) => c.kind === 'rush').map(([s]) => s).filter(s => s !== miss);
    const fakeRb = play.playAction ? 'RB' : undefined;
    let blocks = protectionRules(play, w.shared.offAlign as Alignment[], w.shared.defAlign as Alignment[], rushers).filter(b => b.blocker !== play.screen?.target && b.blocker !== fakeRb);
    if (play.playAction?.boot) {
      // The backside end is left for the rolling QB to outrun.
      const away = -(w.shared.fakeSign as number), def = w.shared.defAlign as Alignment[];
      const end = rushers.map(r => def.find(d => d.slot === r)!).filter(d => Math.sign(d.y - w.losY) === away).sort((a, b) => Math.abs(b.y - w.losY) - Math.abs(a.y - w.losY))[0];
      if (end) { blocks = blocks.filter(b => b.target !== end.slot || b.kind !== 'pass'); readFake(w, w.byId.get(`D:${end.slot}`)!); }
    }
    for (const b of blocks) addBlock(w, b);
    for (const o of w.actors.filter(a => a.side === 'O')) {
      if (o.slot === 'QB') w.brains.set(o.id, play.screen ? qbScreen : qbPass);
      else if (play.screen && OL.includes(o.slot)) w.brains.set(o.id, screenBlock);
      else if (OL.includes(o.slot) || blocks.some(b => b.blocker === o.slot)) w.brains.set(o.id, passBlock);
      else if (play.routes?.[o.slot]) w.brains.set(o.id, routeRunner);
      else w.brains.set(o.id, passBlock);
      if (fakeRb && o.slot === fakeRb) { w.shared.fakeAfter = w.brains.get(o.id); w.brains.set(o.id, fakeBack); }
    }
    const keep = { ...(play.routes ?? {}) }; for (const b of blocks) delete keep[b.blocker];
    w.play = { ...play, routes: keep, reads: (play.reads ?? []).filter(r => keep[r]) };
    prepareRoutes(w);
    if (fakeRb && w.byId.get('O:' + fakeRb)) w.byId.get('O:' + fakeRb)!.mem.startAt = 1.2;
  } else {
    const sign = (w.shared.flip ? -1 : 1) as 1 | -1, aimY = play.run!.aimY * sign;
    const runner = play.run!.carrier;
    w.shared.runSign = Math.sign(aimY) || 1; w.shared.aimY = aimY; w.shared.carrierSlot = runner;
    const blocks = runBlockRules(play.run!.concept, aimY, w.shared.offAlign as Alignment[], w.shared.defAlign as Alignment[]).filter(b => b.blocker !== runner);
    for (const b of blocks) addBlock(w, b);
    for (const o of w.actors.filter(a => a.side === 'O')) w.brains.set(o.id, o.slot === 'QB' ? qbHandoff : o.slot === runner ? rbToMesh : runBlock);
    w.systems.push(pitchSystem);
  }
  w.looseBrain = (self, ww) => go(self, ww, ww.ball.x, ww.ball.y, { arrive: false });
  w.systems.push(ballSystem, looseBallSystem, attemptTackles, whistleSystem);
}

