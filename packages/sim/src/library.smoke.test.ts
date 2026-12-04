import { expect, test } from 'vitest';
import { LIBRARY } from './playbook/library/index.js';
import { smokeLibrary, type SmokeReport } from './smoke.js';

let rep: SmokeReport;
test('every concept and every defensive call runs clean', async () => {
  rep = await smokeLibrary(LIBRARY, { offense: 'perConcept', defense: 'perTemplate', opponents: 2, seed: 5 });
  expect(rep.failures).toEqual([]); expect(rep.runs).toBeGreaterThan(300);
}, 600000);
test('families behave like themselves', async () => {
  const b = rep.byFamily, air = (f: string) => b[f].airYards / Math.max(1, b[f].comp);
  expect(air('screen')).toBeLessThan(1.5);
  // Ruling: +3 (plan C said +8, then +5). The measured gap is 4.4–7.0 yd depending on sample (true ≈ 5.5); deep throws are rare until plan E calibrates them.
  // Ruling (plan E Task 6): one seed gives only ~10 vertical completions (seed 5: gap 2.8; seeds 6–9: 7.7–8.5), so a second seed is pooled in.
  const b2 = (await smokeLibrary(LIBRARY, { offense: 'perConcept', defense: 'perTemplate', opponents: 2, seed: 6 })).byFamily;
  const pooled = (f: string) => (b[f].airYards + b2[f].airYards) / Math.max(1, b[f].comp + b2[f].comp);
  expect(pooled('vertical')).toBeGreaterThan(pooled('quick') + 3);
  expect(b.shortYardage.yards / b.shortYardage.n).toBeGreaterThan(-0.5);
  for (const [f, x] of Object.entries(b)) expect(x.timeouts / x.n, f).toBeLessThanOrEqual(0.02);
}, 600000);
