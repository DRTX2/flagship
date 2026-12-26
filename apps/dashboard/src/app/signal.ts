// Signal flags: each feature flag gets a design derived from its key, so people recognise it at a
// glance in a long list. Patterns and colors come from the maritime signal flags.

const PATTERNS = [
  'M12 0h12v18H12z', //                       halves
  'M0 9h24v9H0z', //                          bands
  'M12 1.5 22 9l-10 7.5L2 9z', //             diamond
  'M9.5 0h5v18h-5zM0 6.5h24v5H0z', //     cross
  'M7 5h10v8H7z', //                          square
  'M0 0h12v9H0zM12 9h12v9H12z', //            quarters
  'M0 0h24L0 18z', //                         diagonal
  'M8 0h8v18H8z', //                          pale
  'M0 0l12 9L0 18z', //                       triangle
  'M0 0h3l21 15.5V18h-3L0 2.5zM24 0h-3L0 15.5V18h3L24 2.5z', // saltire
];
const COLORS = [
  ['#ffffff', '#c8323c'], ['#f2c230', '#1f4fa3'], ['#ffffff', '#1f4fa3'], ['#f2c230', '#c8323c'],
  ['#1f4fa3', '#ffffff'], ['#c8323c', '#ffffff'], ['#f2c230', '#20242e'], ['#ffffff', '#20242e'],
];

export function signalFor(key: string) {
  let h = 2166136261; // FNV-1a
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0; // spread the high bits: similar keys must not look alike
  const [field, charge] = COLORS[(h >>> 8) % COLORS.length];
  return { field, charge, path: PATTERNS[h % PATTERNS.length] };
}
