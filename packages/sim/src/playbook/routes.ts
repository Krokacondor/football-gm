export const ROUTE_NAMES = ['go', 'slant', 'out', 'in', 'dig', 'post', 'corner', 'curl', 'comeback', 'flat', 'drag', 'seam', 'wheel', 'angle', 'checkdown', 'whip',
  'hitch', 'fade', 'swing', 'arrow', 'stick', 'postCorner', 'sluggo', 'bubble', 'tunnel', 'sit'] as const;
export type RouteName = typeof ROUTE_NAMES[number];

/** Relative waypoints: dx downfield, dy toward the receiver's own sideline ("outside"). Depth defaults per route. */
const SHAPES: Record<RouteName, (d: number) => [number, number][]> = {
  go: () => [[3, 0.4], [60, 1.3]],
  seam: () => [[3, -0.5], [60, -1.6]],
  slant: (d) => [[d, 0], [d + 4, -4], [d + 9, -8]],
  out: (d) => [[d, 0], [d - 0.5, 12]],
  in: (d) => [[d, 0], [d, -14]],
  dig: (d) => [[d, 0], [d, -24]],
  post: (d) => [[d, 0], [d + 22, -10]],
  corner: (d) => [[d, 0], [d + 12, 9]],
  curl: (d) => [[d, 0], [d - 1.8, -1.2]],
  comeback: (d) => [[d, 0], [d - 2.5, 2.5]],
  flat: (d) => [[d, 3], [d + 1.5, 10]],
  drag: (d) => [[d, -1.5], [d + 0.5, -26]],
  wheel: () => [[1, 4], [4, 8], [40, 9]],
  angle: () => [[0.5, 3], [5, -1.5], [6, -4]],
  checkdown: () => [[2, 2], [4, 2.5]],
  whip: (d) => [[d, -2.5], [d, 5]],
  hitch: (d) => [[d, 0.3], [d - 1.5, -0.5]],
  fade: () => [[3, 1], [28, 6.5]],
  swing: () => [[-1, 2], [-1.5, 6], [1, 10]],
  arrow: () => [[1, 2], [3, 5], [4, 9]],
  stick: (d) => [[d, 0], [d - 0.5, -1]],
  postCorner: (d) => [[d, 0], [d + 4, -3], [d + 16, 8]],
  sluggo: (d) => [[d + 1, -3], [d + 3, -3.5], [40, 1]],
  bubble: () => [[-1, 1.5], [-1.2, 4], [0, 6]],
  tunnel: () => [[-0.5, 0.5], [-1, -3], [-1.5, -6]],
  sit: (d) => [[d, 0], [d - 0.5, 0]],
};
export const ROUTE_DEPTH: Record<RouteName, number> = {
  go: 0, seam: 0, slant: 2, out: 10, in: 10, dig: 14, post: 12, corner: 12, curl: 12, comeback: 15, flat: 1, drag: 3, wheel: 0, angle: 0, checkdown: 0, whip: 4,
  hitch: 6, fade: 0, swing: 0, arrow: 0, stick: 5, postCorner: 12, sluggo: 2, bubble: 0, tunnel: 0, sit: 8,
};
const SIDELINE = 25.2;

/** Absolute local waypoints for a receiver aligned at alignY (x of alignment is added by the caller via `origin`). */
export function routePath(name: RouteName, depth: number | undefined, alignY: number, origin: { x: number } = { x: 0 }, ballY = 0): { x: number; y: number }[] {
  const out = alignY - ballY >= 0 ? 1 : -1, d = depth ?? ROUTE_DEPTH[name];
  return SHAPES[name](d).map(([dx, dy]) => ({ x: origin.x + dx, y: Math.max(-SIDELINE, Math.min(SIDELINE, alignY + dy * out)) }));
}
