import { expect, test } from 'vitest';
import { commitLabel } from './calibrate.js';

test('a report run on uncommitted engine changes says so instead of naming the last commit alone', () => {
  expect(commitLabel('fe9f4bb', '')).toBe('fe9f4bb');
  expect(commitLabel('28746e0', ' M packages/sim/src/checks.ts\n')).toBe('28746e0 + uncommitted changes');
});
