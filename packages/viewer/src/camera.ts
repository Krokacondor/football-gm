/** Camera centre in absolute field x: a little ahead of the ball, toward the goal the offense attacks. */
export const cameraTarget = (ballX: number, offenseDir: 1 | -1): number => ballX + 7 * offenseDir;
/** Smoothly follow; with reduced motion, hold still and cut only when the ball leaves the central band. */
export function nextCamera(current: number, target: number, dt: number, reduced: boolean): number {
  if (reduced) return Math.abs(target - current) > 12 ? target : current;
  return current + (target - current) * (1 - Math.exp(-dt * 3.2));
}
