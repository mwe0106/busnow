/**
 * Verification stage (06 USA-22, T-A11): recompute every ratio of 03 §2-2 / §2-3 / §2-4 from the
 * theme tokens and compare with the design table (±0.02). Catches a token changed without the table.
 */
import { Colors, CongestionColor, RouteTypeColor } from '@/constants/theme';

/** WCAG 2.x contrast ratio (same formula as contrast.test.ts, kept local so that file's tests are not re-run). */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const n = parseInt(hex.slice(1), 16);
    const [r, g, bl] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

type Token = keyof typeof Colors.light;

// 03 §2-2: [fg, bg, light, dark]
const TABLE: [Token, Token, number, number][] = [
  ['text', 'background', 18.47, 17.29],
  ['text', 'surface', 16.78, 15.17],
  ['text', 'accentContainer', 15.94, 12.87],
  ['text', 'warningContainer', 16.95, 12.58],
  ['text', 'dangerContainer', 16.17, 14.39],
  ['textSecondary', 'background', 6.08, 8.14],
  ['textSecondary', 'surface', 5.52, 7.14],
  ['textSecondary', 'accentContainer', 5.25, 6.06],
  ['textSecondary', 'warningContainer', 5.58, 5.92],
  ['textSecondary', 'dangerContainer', 5.32, 6.77],
  ['accent', 'background', 5.48, 6.87],
  ['accent', 'surface', 4.98, 6.03],
  ['accent', 'accentContainer', 4.73, 5.12],
  ['onAccent', 'accent', 5.48, 6.87],
  ['onAccent', 'accentPressed', 7.4, 9.42],
  ['danger', 'background', 5.62, 6.87],
  ['danger', 'surface', 5.11, 6.02],
  ['danger', 'dangerContainer', 4.92, 5.71],
  ['onAccent', 'danger', 5.62, 6.87],
  ['success', 'background', 5.07, 8.6],
  ['success', 'surface', 4.6, 7.54],
  ['warning', 'background', 6.33, 10.65],
  ['warning', 'surface', 5.75, 9.34],
  ['warning', 'warningContainer', 5.81, 7.74],
  ['inverseText', 'inverseSurface', 12.2, 14.51],
  ['inverseAccent', 'inverseSurface', 6.64, 5.81],
  ['borderStrong', 'background', 4.16, 3.98],
  ['borderStrong', 'surface', 3.78, 3.49],
  ['border', 'background', 1.27, 1.42],
];

const round = (n: number) => Math.round(n * 100) / 100;

describe('03 §2-2 table matches the theme tokens (±0.02) [USA-22]', () => {
  it.each(TABLE)('%s / %s', (fg, bg, light, dark) => {
    expect(Math.abs(contrast(Colors.light[fg], Colors.light[bg]) - light)).toBeLessThanOrEqual(0.02);
    expect(Math.abs(contrast(Colors.dark[fg], Colors.dark[bg]) - dark)).toBeLessThanOrEqual(0.02);
  });

  it('03 §2-3 badge text ratios', () => {
    const expected = { trunk: 6.4, branch: 6.91, circular: 10.16, express: 4.8, village: 6.91, airport: 6.34, night: 11.21, other: 5.33 };
    for (const [type, ratio] of Object.entries(expected)) {
      const { fg, bg } = RouteTypeColor[type as keyof typeof RouteTypeColor];
      expect({ type, ratio: round(contrast(fg, bg)) }).toEqual({ type, ratio });
    }
  });

  it('03 §2-4 congestion icons on background / surface', () => {
    const expected = {
      light: { relaxed: [5.07, 4.6], normal: [5.48, 4.98], crowded: [5.02, 4.56], very_crowded: [5.62, 5.11], unknown: [4.83, 4.39] },
      dark: { relaxed: [8.6, 7.54], normal: [6.87, 6.03], crowded: [8.87, 7.78], very_crowded: [6.87, 6.02], unknown: [7.32, 6.42] },
    } as const;
    for (const scheme of ['light', 'dark'] as const) {
      for (const [level, [onBg, onSurface]] of Object.entries(expected[scheme])) {
        const color = CongestionColor[scheme][level as keyof (typeof expected)['light']];
        expect(Math.abs(contrast(color, Colors[scheme].background) - onBg)).toBeLessThanOrEqual(0.02);
        expect(Math.abs(contrast(color, Colors[scheme].surface) - onSurface)).toBeLessThanOrEqual(0.02);
      }
    }
  });

  it.each(['light', 'dark'] as const)('%s: congestion icons stay ≥ 3:1 on a highlighted (accentContainer) stop row', (scheme) => {
    for (const color of Object.values(CongestionColor[scheme])) {
      expect(contrast(color, Colors[scheme].accentContainer)).toBeGreaterThanOrEqual(3);
    }
  });
});
