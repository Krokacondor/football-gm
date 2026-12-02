export const ROUTE_NAMES = ['go', 'slant', 'out', 'in', 'dig', 'post', 'corner', 'curl', 'comeback', 'flat', 'drag', 'seam', 'wheel', 'angle', 'checkdown', 'whip'] as const;
export type RouteName = typeof ROUTE_NAMES[number];

/** Relative waypoints: dx downfield, dy toward the receiver's own sideline ("outside"). Depth defaults per route. */
const SHAPES: Record<RouteName, (d: number) => [number, number][]> = {
  go: () => [[3, 0.4], [45, 1]],
  seam: () => [[3, -0.5], [45, -1.2]],
  slant: (d) => [[d, 0], [d + 5, -5], [d + 14, -12]],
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
};
const DEFAULT_DEPTH: Record<RouteName, number> = {
  go: 0, seam: 0, slant: 2, out: 10, in: 10, dig: 14, post: 12, corner: 12, curl: 12, comeback: 15, flat: 1, drag: 3, wheel: 0, angle: 0, checkdown: 0, whip: 4,
};
const SIDELINE = 25.2;

/** Absolute local waypoints for a receiver aligned at alignY (x of alignment is added by the caller via `origin`). */
export function routePath(name: RouteName, depth: number | undefined, alignY: number, origin: { x: number } = { x: 0 }, ballY = 0): { x: number; y: number }[] {
  const out = alignY - ballY >= 0 ? 1 : -1, d = depth ?? DEFAULT_DEPTH[name];
  return SHAPES[name](d).map(([dx, dy]) => ({ x: origin.x + dx, y: Math.max(-SIDELINE, Math.min(SIDELINE, alignY + dy * out)) }));
}
