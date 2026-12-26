import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeChanges } from '../src/app/changes.ts';
import { signalFor } from '../src/app/signal.ts';

const variations = [false, true];
const base = { enabled: true, offVariation: 0, fallthrough: { variation: 1 }, rules: [] };
const rule = (id: string, description?: string) => ({ id, description, clauses: [{ attribute: 'email', op: 'endsWith' as const, values: ['@acme.com'] }], serve: { variation: 1 } });

test('no edits, no changes', () => assert.deepEqual(describeChanges(base, structuredClone(base), variations), []));

test('describes every kind of edit in plain words', () => {
  const after = { enabled: false, offVariation: 1, fallthrough: { rollout: [{ variation: 0, weight: 70_000 }, { variation: 1, weight: 30_000 }] }, rules: [rule('a', 'Staff')] };
  assert.deepEqual(describeChanges(base, after, variations), [
    'Turn the flag off: everyone gets true',
    'When off, serve true instead of false',
    'By default, serve 70% false, 30% true instead of true',
    'Add "Staff": if email ends with @acme.com, serve true',
  ]);
});

test('tells removed, changed, renamed and reordered rules apart', () => {
  const before = { ...base, rules: [rule('a', 'A'), rule('b', 'B'), rule('c', 'C')] };
  const changes = (rules: object[]) => describeChanges(before, { ...base, rules } as typeof before, variations);
  assert.deepEqual(changes([before.rules[0], before.rules[1]]), ['Remove "C"']);
  assert.deepEqual(changes([before.rules[1], before.rules[0], before.rules[2]]), ['Change the order of the rules']);
  assert.deepEqual(changes([rule('a', 'Z'), before.rules[1], before.rules[2]]), ['Rename "A" to "Z"']);
  assert.deepEqual(changes([{ ...before.rules[0], serve: { variation: 0 } }, before.rules[1], before.rules[2]]), ['Change "A": if email ends with @acme.com, serve false']);
});

test('a key always gets the same signal flag, and similar keys look different', () => {
  assert.deepEqual(signalFor('checkout-v2'), signalFor('checkout-v2'));
  const looks = new Set(Array.from({ length: 20 }, (_, i) => JSON.stringify(signalFor(`checkout-v${i}`))));
  assert.ok(looks.size >= 14, `${looks.size} distinct of 20`);
});
