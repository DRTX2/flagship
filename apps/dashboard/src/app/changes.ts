import type { Clause, EnvConfig, Op, Serve, Value } from './api';

// Pure, so it is tested without Angular (test/changes.test.ts).

export const OP_LABELS: Record<Op, string> = {
  in: 'is one of', contains: 'contains', startsWith: 'starts with', endsWith: 'ends with',
  lt: '<', lte: '≤', gt: '>', gte: '≥', semverGte: 'version ≥', semverLt: 'version <',
};

export const show = (v: Value | undefined): string => (typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v));

/** Shares of each variation, in percent. */
export function shares(s: Serve): { variation: number; percent: number }[] {
  return 'variation' in s ? [{ variation: s.variation, percent: 100 }] : s.rollout.map((r) => ({ variation: r.variation, percent: r.weight / 1000 }));
}

const serving = (s: Serve, variations: Value[]) =>
  shares(s).filter((p) => p.percent > 0).map((p) => (p.percent === 100 ? show(variations[p.variation]) : `${p.percent}% ${show(variations[p.variation])}`)).join(', ') || 'nothing';
const condition = (c: Clause) => `${c.attribute} ${c.negate ? 'not ' : ''}${OP_LABELS[c.op]} ${c.values.join(', ') || '(no values)'}`;

type Config = Pick<EnvConfig, 'enabled' | 'offVariation' | 'fallthrough' | 'rules'>;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** What saving will do, one plain sentence per change, for a person to check before it goes live. */
export function describeChanges(before: Config, after: Config, variations: Value[]): string[] {
  const out: string[] = [];
  if (before.enabled !== after.enabled) out.push(after.enabled ? 'Turn the flag on' : `Turn the flag off: everyone gets ${show(variations[after.offVariation])}`);
  if (before.offVariation !== after.offVariation) out.push(`When off, serve ${show(variations[after.offVariation])} instead of ${show(variations[before.offVariation])}`);
  if (!same(before.fallthrough, after.fallthrough)) out.push(`By default, serve ${serving(after.fallthrough, variations)} instead of ${serving(before.fallthrough, variations)}`);

  const old = new Map(before.rules.map((r) => [r.id, r]));
  const name = (r: Config['rules'][number], i: number) => (r.description ? `"${r.description}"` : `rule ${i + 1}`);
  after.rules.forEach((r, i) => {
    const prev = old.get(r.id);
    const text = `if ${r.clauses.map(condition).join(' and ')}, serve ${serving(r.serve, variations)}`;
    if (!prev) out.push(`Add ${name(r, i)}: ${text}`);
    else if (!same(prev.clauses, r.clauses) || !same(prev.serve, r.serve)) out.push(`Change ${name(r, i)}: ${text}`);
    else if (prev.description !== r.description) out.push(`Rename ${name(prev, i)} to ${name(r, i)}`);
  });
  const kept = new Set(after.rules.map((r) => r.id));
  before.rules.forEach((r, i) => { if (!kept.has(r.id)) out.push(`Remove ${name(r, i)}`); });
  const order = (from: Config, other: Set<string>) => from.rules.map((r) => r.id).filter((id) => other.has(id));
  if (!same(order(before, kept), order(after, new Set(old.keys())))) out.push('Change the order of the rules');
  return out;
}
