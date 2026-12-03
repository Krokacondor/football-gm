import type { RouteName } from '../routes.js';
import type { Beat } from '../situations.js';
import type { Family, Needs, PassConcept, Role } from './concepts.js';

type R = Partial<Record<Role, RouteName | [RouteName, number]>>;
const SPREAD: Needs = { only: ['spread', 'trips', 'bunch', 'empty', 'pistol', 'ace', 'twoTE', 'iForm', 'split'] };
function c(family: Family, id: string, name: string, routes: R, reads: Role[], beats: Beat[], o: Partial<PassConcept> = {}): PassConcept {
  const quick = family === 'quick' || family === 'redZone';
  return { id, name, family, reads, beats, dropSteps: quick ? 3 : 5, tags: family === 'quick' ? ['quick'] : family === 'vertical' ? ['deep'] : [], needs: SPREAD,
    routes: Object.fromEntries(Object.entries(routes).map(([k, v]) => [k, Array.isArray(v) ? { route: v[0], depth: v[1] } : { route: v }])), ...o };
}
const q = (id: string, name: string, routes: R, reads: Role[], beats: Beat[], o?: Partial<PassConcept>) => c('quick', id, name, routes, reads, beats, o);
const d = (id: string, name: string, routes: R, reads: Role[], beats: Beat[], o?: Partial<PassConcept>) => c('dropback', id, name, routes, reads, beats, o);
const v = (id: string, name: string, routes: R, reads: Role[], beats: Beat[], o?: Partial<PassConcept>) => c('vertical', id, name, routes, reads, beats, o);
const MAXN: Needs = { back: true, only: ['iForm', 'twoTE', 'ace', 'split', 'heavy', 'pistol'] };
const m = (id: string, name: string, routes: R, reads: Role[]) => c('max', id, name, routes, reads, ['blitz', 'c3', 'press'], { protection: 'max', tags: ['deep'], needs: MAXN });
const rz = (id: string, name: string, routes: R, reads: Role[], beats: Beat[]) => c('redZone', id, name, routes, reads, beats);
const PAN: Needs = { back: true, only: ['iForm', 'ace', 'twoTE', 'pistol', 'split', 'heavy', 'spread', 'trips'] };
const pa = (id: string, name: string, fake: 'insideZone' | 'outsideZone' | 'power', boot: boolean, routes: R, reads: Role[], beats: Beat[]) =>
  c('playAction', id, name, routes, reads, beats, { playAction: boot ? { fake, boot } : { fake }, needs: PAN, tags: boot ? [] : ['deep'] });
const sc = (id: string, name: string, role: Role, kind: 'rb' | 'wr' | 'te', routes: R, needs: Needs = SPREAD, release?: number) =>
  c('screen', id, name, routes, [role], ['blitz', 'man', 'press'], { screen: { role, kind, release }, needs, tags: ['quick'], dropSteps: 3 });

export const PASS_CONCEPTS: PassConcept[] = [
  // Quick game
  q('slants', 'All Slants', { S1: 'slant', S2: 'slant', W1: 'slant', B: 'checkdown' }, ['S2', 'S1', 'W1', 'B'], ['man', 'blitz', 'c3']),
  q('slant-flat', 'Slant-Flat', { S1: 'slant', S2: 'flat', W1: 'slant', W2: 'flat' }, ['S1', 'S2', 'W1'], ['c3', 'blitz', 'zone']),
  q('stick', 'Stick', { S1: 'go', S2: 'stick', S3: 'flat', W1: 'slant' }, ['S2', 'S3', 'W1'], ['zone', 'c3', 'c4']),
  q('stick-2', 'Stick Doubles', { S1: 'fade', S2: 'stick', B: 'flat', W1: 'slant' }, ['S2', 'B', 'W1'], ['zone', 'c3']),
  q('snag', 'Snag', { S1: ['corner', 10], S2: ['sit', 5], S3: 'flat', W1: 'hitch' }, ['S1', 'S2', 'S3'], ['zone', 'c3', 'c2']),
  q('spacing', 'Spacing', { S1: 'hitch', S2: ['sit', 5], S3: 'flat', W1: 'hitch', B: 'checkdown' }, ['S2', 'S1', 'S3', 'W1'], ['zone', 'c4', 'c3']),
  q('hitch-seam', 'Hitch-Seam', { S1: 'hitch', S2: 'seam', W1: 'hitch', W2: 'seam' }, ['S2', 'S1', 'W2', 'W1'], ['c3', 'zone']),
  q('speed-out', 'Speed Out', { S1: ['out', 5], W1: ['out', 5], S2: 'seam', B: 'checkdown' }, ['S1', 'W1', 'S2'], ['c3', 'zone']),
  q('fade-out', 'Fade-Out', { S1: 'fade', S2: ['out', 5], W1: 'fade', W2: ['out', 5] }, ['S2', 'W2', 'S1', 'W1'], ['c2', 'press', 'man']),
  q('double-hitch', 'Double Hitch', { S1: 'hitch', S2: 'hitch', W1: 'hitch', W2: 'hitch', B: 'checkdown' }, ['S2', 'S1', 'W2', 'W1'], ['c3', 'c4', 'zone'], { needs: { families: ['empty', 'spread', 'trips', 'bunch'] } }),
  q('quick-out', 'Quick Out', { S1: 'slant', S2: ['out', 4], W1: 'hitch', B: 'flat' }, ['S2', 'S1', 'W1'], ['zone', 'blitz']),
  q('arrows', 'Slant-Arrow', { S1: 'slant', S2: 'arrow', W1: 'slant', W2: 'arrow' }, ['S1', 'S2', 'W1'], ['man', 'blitz']),
  q('whip', 'Whip', { S2: 'whip', S1: 'slant', W1: 'hitch', B: 'checkdown' }, ['S2', 'S1', 'W1', 'B'], ['man', 'press']),
  q('te-stick', 'Tight End Stick', { TE: 'stick', S1: 'fade', W1: 'slant', B: 'flat' }, ['TE', 'B', 'W1'], ['zone', 'c3']),
  q('angle', 'Angle', { S1: 'hitch', B: 'angle', W1: 'slant', S2: 'seam' }, ['B', 'S1', 'W1'], ['man', 'blitz']),
  q('hitch-flat', 'Hitch-Flat', { S1: 'hitch', S2: 'flat', W1: 'hitch', W2: 'flat' }, ['S1', 'S2', 'W1'], ['c3', 'zone']),
  q('pivot', 'Pivot', { S1: 'go', S2: ['whip', 5], S3: 'flat', W1: 'hitch' }, ['S2', 'S3', 'W1'], ['man']),
  // Dropback
  d('dagger', 'Dagger', { S2: 'seam', S1: ['dig', 14], S3: ['drag', 4], W1: 'go', B: 'checkdown' }, ['S2', 'S1', 'S3', 'B'], ['c3', 'c4', 'zone'], { tags: ['deep'] }),
  d('dagger-2', 'Dagger Doubles', { S2: 'seam', S1: ['dig', 14], W2: ['drag', 4], W1: 'go', B: 'checkdown' }, ['S2', 'S1', 'W2', 'B'], ['c3', 'zone'], { tags: ['deep'] }),
  d('mesh', 'Mesh', { S2: ['drag', 2], W2: ['drag', 5], S1: ['corner', 10], W1: ['curl', 10], B: 'angle' }, ['S1', 'W2', 'S2', 'B'], ['man', 'press', 'blitz']),
  d('curl-flat', 'Curl-Flat', { S1: ['curl', 12], S2: 'flat', W1: ['curl', 12], W2: 'flat', B: 'checkdown' }, ['S1', 'S2', 'W1', 'B'], ['c3', 'zone']),
  d('smash', 'Smash', { S1: 'hitch', S2: ['corner', 12], W1: 'hitch', W2: ['corner', 12] }, ['S2', 'S1', 'W2', 'W1'], ['c2', 'zone']),
  d('flood', 'Flood', { S1: 'go', S2: ['out', 10], B: 'flat', W1: 'post' }, ['S2', 'B', 'S1'], ['c3', 'zone']),
  d('flood-trips', 'Trips Flood', { S1: 'go', S2: ['out', 10], S3: 'flat', W1: ['dig', 14] }, ['S2', 'S3', 'S1'], ['c3', 'zone']),
  d('levels', 'Levels', { S1: ['dig', 12], S2: ['in', 6], W1: 'go', W2: 'seam', B: 'checkdown' }, ['S2', 'S1', 'W2', 'B'], ['zone', 'c4']),
  d('drive', 'Drive', { S2: ['drag', 3], S1: ['dig', 12], W1: 'post', B: 'checkdown' }, ['S2', 'S1', 'B'], ['man', 'zone']),
  d('shallow', 'Shallow Cross', { W2: ['drag', 2], S2: ['dig', 12], S1: 'go', W1: ['curl', 12], B: 'checkdown' }, ['W2', 'S2', 'W1', 'B'], ['man', 'c3']),
  d('te-cross', 'Tight End Cross', { TE: ['drag', 7], S1: 'post', W1: ['dig', 14], B: 'checkdown' }, ['TE', 'W1', 'B'], ['man', 'zone']),
  d('sail', 'Sail', { S1: 'go', S2: ['corner', 12], S3: 'flat', W1: ['curl', 12] }, ['S2', 'S3', 'S1'], ['c3', 'c4']),
  d('spot', 'Spot', { S1: ['corner', 10], S2: ['sit', 6], B: 'flat', W1: ['curl', 12] }, ['S1', 'S2', 'B'], ['zone', 'c2']),
  d('dig-post', 'Dig-Post', { S1: 'post', S2: ['dig', 14], W1: ['dig', 14], B: 'checkdown' }, ['S2', 'S1', 'W1'], ['c4', 'c3'], { tags: ['deep'] }),
  d('curl-wheel', 'Curl-Wheel', { S1: ['curl', 12], B: 'wheel', S2: 'seam', W1: ['curl', 12] }, ['S2', 'B', 'S1'], ['man', 'c3']),
  d('comebacks', 'Comebacks', { S1: ['comeback', 15], W1: ['comeback', 15], S2: 'seam', B: 'checkdown' }, ['S1', 'W1', 'S2', 'B'], ['c3', 'press']),
  d('crossers', 'Crossers', { S2: ['drag', 5], W2: ['dig', 12], S1: 'go', W1: 'go', B: 'checkdown' }, ['W2', 'S2', 'B'], ['man']),
  d('y-option', 'Tight End Option', { TE: ['whip', 6], S1: 'go', W1: ['dig', 14], B: 'checkdown' }, ['TE', 'W1', 'B'], ['man', 'zone']),
  d('outs', 'Outs and Ins', { S1: ['out', 10], W1: ['out', 10], S2: ['in', 10], W2: ['in', 10] }, ['S1', 'W1', 'S2', 'W2'], ['zone', 'c3']),
  d('post-curl', 'Post-Curl', { S1: 'post', S2: ['curl', 10], W1: ['curl', 12], B: 'checkdown' }, ['S2', 'W1', 'S1', 'B'], ['c3', 'c2']),
  d('hooks', 'Hooks', { S1: ['curl', 12], S2: ['curl', 8], S3: 'flat', W1: ['curl', 12] }, ['S2', 'S1', 'S3', 'W1'], ['zone', 'c3']),
  d('trips-cross', 'Trips Cross', { S3: ['drag', 5], S2: ['dig', 12], S1: 'go', W1: 'post' }, ['S2', 'S3', 'W1'], ['man', 'c4']),
  d('china', 'Corner-In', { S1: ['in', 8], S2: ['corner', 12], W1: ['out', 10], B: 'checkdown' }, ['S2', 'S1', 'W1', 'B'], ['c2', 'c4']),
  // Vertical
  v('verts', 'Four Verticals', { S1: 'go', S2: 'seam', W1: 'go', W2: 'seam', B: 'checkdown' }, ['S2', 'W2', 'S1', 'W1'], ['c3', 'c2'], { needs: { families: ['empty', 'spread', 'trips', 'pistol'] } }),
  v('post-wheel', 'Post-Wheel', { S1: 'post', S2: 'wheel', W1: 'go', B: 'checkdown' }, ['S2', 'S1', 'W1'], ['man', 'c3']),
  v('double-post', 'Double Post', { S1: 'post', S2: ['post', 10], W1: 'go', B: 'checkdown' }, ['S2', 'S1', 'W1', 'B'], ['c4', 'c3']),
  v('sluggo-seam', 'Sluggo-Seam', { S1: 'sluggo', S2: 'seam', W1: 'go', B: 'checkdown' }, ['S1', 'S2', 'W1'], ['c3', 'press']),
  v('post-corner', 'Post-Corner', { S1: 'postCorner', S2: ['drag', 5], W1: 'post' }, ['S1', 'S2', 'W1'], ['c4', 'man']),
  v('go-hitch', 'Go-Hitch', { S1: 'go', S2: 'hitch', W1: 'go', W2: 'hitch' }, ['S1', 'W1', 'S2', 'W2'], ['press', 'man']),
  v('seam-read', 'Seam Read', { S2: 'seam', W2: 'seam', S1: ['curl', 15], W1: ['curl', 15] }, ['S2', 'W2', 'S1', 'W1'], ['c3', 'c2']),
  v('trips-verts', 'Trips Verticals', { S1: 'go', S2: 'seam', S3: 'seam', W1: 'go' }, ['S2', 'S3', 'S1', 'W1'], ['c3', 'c2']),
  v('deep-cross', 'Deep Cross', { S1: 'go', S2: 'post', W1: ['dig', 18] }, ['S2', 'W1', 'S1'], ['c3', 'man']),
  v('fade-seam', 'Fade-Seam', { S1: 'fade', S2: 'seam', W1: 'fade', B: 'checkdown' }, ['S2', 'S1', 'W1', 'B'], ['c2', 'press']),
  v('wheel-post', 'Wheel-Post', { B: 'wheel', S1: 'post', S2: ['dig', 14] }, ['S1', 'B', 'S2'], ['man', 'c3']),
  // Max protection
  m('max-post', 'Max Post', { S1: 'post', W1: ['dig', 16] }, ['S1', 'W1']),
  m('max-go', 'Max Double Go', { S1: 'go', W1: 'go' }, ['S1', 'W1']),
  m('max-dig', 'Max Dig', { S1: ['dig', 16], W1: 'post' }, ['W1', 'S1']),
  m('max-comeback', 'Max Comeback', { S1: ['comeback', 18], W1: 'go' }, ['S1', 'W1']),
  m('max-sluggo', 'Max Sluggo', { S1: 'sluggo', W1: ['curl', 14] }, ['S1', 'W1']),
  m('max-pc', 'Max Post-Corner', { S1: 'postCorner', W1: ['dig', 15] }, ['S1', 'W1']),
  // Red zone
  rz('rz-fade', 'Fade', { S1: 'fade', W1: 'fade', S2: 'flat', B: 'checkdown' }, ['S1', 'W1', 'S2'], ['press', 'man']),
  rz('rz-slant-fade', 'Slant-Fade', { S1: 'fade', S2: 'slant', W1: 'slant' }, ['S2', 'S1', 'W1'], ['man', 'c2']),
  rz('rz-corner-flat', 'Corner-Flat', { S2: ['corner', 8], B: 'flat', S1: ['in', 5] }, ['S2', 'B', 'S1'], ['c2', 'zone']),
  rz('rz-snag', 'Red Zone Snag', { S1: ['corner', 8], S2: ['sit', 4], S3: 'flat' }, ['S2', 'S3', 'S1'], ['zone']),
  rz('rz-pick', 'Pick Mesh', { S2: ['drag', 1], W2: ['drag', 2], S1: ['hitch', 4], W1: 'fade' }, ['W2', 'S2', 'S1'], ['man', 'blitz']),
  rz('rz-te-corner', 'Tight End Corner', { TE: ['corner', 8], S1: 'slant', W1: 'fade' }, ['TE', 'S1', 'W1'], ['man', 'c2']),
  rz('rz-outs', 'Red Zone Outs', { S1: ['out', 5], S2: ['in', 5], W1: ['out', 5] }, ['S1', 'S2', 'W1'], ['zone']),
  rz('rz-post-sit', 'Post-Sit', { S1: ['post', 6], S2: ['sit', 4], W1: 'slant' }, ['S2', 'S1', 'W1'], ['c4', 'man']),
  rz('rz-double-slant', 'Double Slant', { S1: 'slant', S2: 'slant', W1: 'fade', B: 'checkdown' }, ['S2', 'S1', 'W1', 'B'], ['man', 'blitz']),
  rz('rz-whip-flat', 'Whip-Flat', { S2: ['whip', 3], S3: 'flat', S1: 'fade' }, ['S2', 'S3', 'S1'], ['man']),
  // Play-action
  pa('pa-boot-flood', 'Boot Flood', 'outsideZone', true, { W1: 'go', TE: ['drag', 8], S2: ['drag', 3], S1: 'post' }, ['TE', 'S2', 'W1'], ['zone', 'heavyBox']),
  pa('pa-naked', 'Naked Boot', 'insideZone', true, { W1: ['corner', 12], TE: ['drag', 5], S1: 'post' }, ['TE', 'W1', 'S1'], ['zone', 'heavyBox']),
  pa('pa-post-dig', 'Play-Action Post-Dig', 'insideZone', false, { S1: 'post', W1: ['dig', 16], S2: 'seam' }, ['S1', 'W1', 'S2'], ['c3', 'heavyBox']),
  pa('pa-shot', 'Play-Action Shot', 'outsideZone', false, { S1: 'go', W1: 'post', B: 'checkdown' }, ['W1', 'S1'], ['c3', 'heavyBox']),
  pa('pa-crossers', 'Play-Action Crossers', 'insideZone', false, { S2: ['drag', 10], W1: ['dig', 14], S1: 'go' }, ['S2', 'W1', 'S1'], ['man', 'heavyBox']),
  pa('pa-leak', 'Play-Action Leak', 'outsideZone', false, { S1: 'go', W1: ['curl', 14], TE: ['drag', 3] }, ['W1', 'TE', 'S1'], ['zone']),
  pa('pa-curl-flat', 'Play-Action Curl-Flat', 'insideZone', false, { S1: ['curl', 12], S2: 'flat', W1: ['curl', 12] }, ['S1', 'S2', 'W1'], ['c3']),
  pa('pa-seams', 'Play-Action Seams', 'insideZone', false, { S2: 'seam', W2: 'seam', S1: ['curl', 14] }, ['S2', 'W2', 'S1'], ['c3', 'c2']),
  pa('pa-flood', 'Play-Action Flood', 'power', false, { S1: 'go', S2: ['out', 12], B: 'flat' }, ['S2', 'B', 'S1'], ['c3', 'heavyBox']),
  pa('pa-dagger', 'Play-Action Dagger', 'insideZone', false, { S2: 'seam', S1: ['dig', 14], W1: 'go' }, ['S2', 'S1', 'W1'], ['c4']),
  pa('pa-yankee', 'Play-Action Yankee', 'outsideZone', false, { S1: 'post', W1: ['dig', 18] }, ['S1', 'W1'], ['c3', 'c4']),
  pa('pa-boot-corner', 'Boot Corner', 'outsideZone', true, { W1: ['corner', 12], TE: ['drag', 6], S1: 'go' }, ['W1', 'TE'], ['zone']),
  pa('pa-slants', 'Play-Action Slants', 'insideZone', false, { S1: 'slant', W1: 'slant', S2: 'flat' }, ['S1', 'W1', 'S2'], ['heavyBox', 'blitz']),
  // Screens
  sc('scr-rb', 'Running Back Screen', 'B', 'rb', { B: 'swing', S1: 'go', S2: 'go', W1: 'go' }, { back: true, ...SPREAD }),
  sc('scr-rb-weak', 'Weak Screen', 'B', 'rb', { B: 'swing', W1: 'go', S1: 'go' }, { back: true, backWeak: true, ...SPREAD }),
  sc('scr-middle', 'Middle Screen', 'B', 'rb', { B: 'checkdown', S1: 'go', W1: 'go', S2: 'seam' }, { back: true, ...SPREAD }),
  sc('scr-bubble', 'Bubble', 'S2', 'wr', { S2: 'bubble', S1: 'go', W1: 'go' }, SPREAD, 0),
  sc('scr-bubble-3', 'Trips Bubble', 'S3', 'wr', { S3: 'bubble', S1: 'go', S2: 'go' }, SPREAD, 0),
  sc('scr-tunnel', 'Tunnel Screen', 'S1', 'wr', { S1: 'tunnel', S2: 'go', W1: 'go' }, SPREAD, 0),
  sc('scr-tunnel-weak', 'Weak Tunnel', 'W1', 'wr', { W1: 'tunnel', W2: 'go', S1: 'go' }, SPREAD, 0),
  sc('scr-jailbreak', 'Jailbreak', 'S2', 'wr', { S2: 'tunnel', S1: 'go', W1: 'go' }, SPREAD, 0.3),
  sc('scr-te', 'Tight End Screen', 'TE', 'te', { TE: 'swing', S1: 'go', W1: 'go' }, SPREAD),
  sc('scr-swing', 'Swing Screen', 'B', 'rb', { B: 'swing', S1: 'slant', W1: 'go' }, { back: true, ...SPREAD }, 0.3),
  sc('scr-bubble-weak', 'Weak Bubble', 'W2', 'wr', { W2: 'bubble', W1: 'go', S1: 'go' }, SPREAD, 0),
];
