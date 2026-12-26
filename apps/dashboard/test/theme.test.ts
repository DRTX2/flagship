import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css = readFileSync(new URL('../src/styles.scss', import.meta.url), 'utf8');
const block = (selector: string) => css.slice(css.indexOf(`${selector} {`)).split('}')[0];
const tokens = (source: string, pick: number) => Object.fromEntries(
  [...source.matchAll(/--([\w-]+): (?:light-dark\((#\w{6}), (#\w{6})\)|(#\w{6}))/g)].map((m) => [m[1], m[4] ?? m[2 + pick]]));
const root = block(':root');
const themes = { day: tokens(root, 0), night: tokens(root, 1), sage: tokens(block(":root[data-theme='sage']"), 0), dusk: tokens(block(":root[data-theme='dusk']"), 0) };

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

for (const [name, t] of Object.entries(themes)) {
  test(`${name}: text and state colors are readable on every surface (WCAG AA)`, () => {
    for (const surface of ['bg', 'card', 'sunken']) {
      for (const ink of ['ink', 'muted', 'on', 'danger']) {
        const ratio = contrast(t[ink], t[surface]);
        assert.ok(ratio >= 4.5, `--${ink} on --${surface}: ${ratio.toFixed(2)}`);
      }
    }
    assert.ok(contrast(t.prod, '#1c2740') >= 4.5, 'production badge');
  });
}
