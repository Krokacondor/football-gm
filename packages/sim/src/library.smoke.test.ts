import { expect, test } from 'vitest';
import { LIBRARY } from './playbook/library/index.js';
import { smokeLibrary, type SmokeReport } from './smoke.js';

let rep: SmokeReport;
test('every concept and every defensive call runs clean', async () => {
  rep = await smokeLibrary(LIBRARY, { offense: 'perConcept', defense: 'perTemplate', opponents: 2, seed: 5 });
  expect(rep.failures).toEqual([]); expect(rep.runs).toBeGreaterThan(300);
}, 600000);
test('families behave like themselves', () => {
  const b = rep.byFamily, air = (f: string) => b[f].airYards / Math.max(1, b[f].comp);
  expect(air('screen')).toBeLessThan(1.5);
  // Ruling: +3 (plan C said +8, then +5). The measured gap is 4.4–7.0 yd depending on sample (true ≈ 5.5); deep throws are rare until plan E calibrates them.
  expect(air('vertical')).toBeGreaterThan(air('quick') + 3);
  expect(b.shortYardage.yards / b.shortYardage.n).toBeGreaterThan(-0.5);
  for (const [f, x] of Object.entries(b)) expect(x.timeouts / x.n, f).toBeLessThanOrEqual(0.02);
});
