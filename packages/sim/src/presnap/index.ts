import type { Shell } from '../playbook/schema.js';
import type { Motion } from './motion.js';

/**
 * Everything settled before the snap, decided once and replayed by the play: the offense's motion, the defense's disguise (the shell it
 * shows), the quarterback's coverage read, a blitzer the protection missed, an audible, and the defense's own checks and alerts.
 */
export interface PreSnap {
  motion: Motion | null; shown: Shell | null; read: { ok: boolean; margin: number } | null; protectionMiss: string | null;
  audible: { from: string; to: string } | null; defense: unknown;
}
export const noPreSnap = (): PreSnap => ({ motion: null, shown: null, read: null, protectionMiss: null, audible: null, defense: null });
