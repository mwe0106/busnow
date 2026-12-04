import { Colors, CongestionColor, RouteTypeColor } from '@/constants/theme';

/** WCAG 2.x relative luminance contrast ratio. */
function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
export function contrast(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

// 03 §2-2 (foreground, background, minimum)
const PAIRS: [keyof typeof Colors.light, keyof typeof Colors.light, number][] = [
  ['text', 'background', 4.5],
  ['text', 'surface', 4.5],
  ['text', 'accentContainer', 4.5],
  ['text', 'warningContainer', 4.5],
  ['text', 'dangerContainer', 4.5],
  ['textSecondary', 'background', 4.5],
  ['textSecondary', 'surface', 4.5],
  ['textSecondary', 'accentContainer', 4.5],
  ['textSecondary', 'warningContainer', 4.5],
  ['textSecondary', 'dangerContainer', 4.5],
  ['accent', 'background', 4.5],
  ['accent', 'surface', 4.5],
  ['accent', 'accentContainer', 4.5],
  ['onAccent', 'accent', 4.5],
  ['onAccent', 'accentPressed', 4.5],
  ['danger', 'background', 4.5],
  ['danger', 'surface', 4.5],
  ['danger', 'dangerContainer', 4.5],
  ['onAccent', 'danger', 4.5],
  ['success', 'background', 4.5],
  ['success', 'surface', 4.5],
  ['warning', 'background', 4.5],
  ['warning', 'surface', 4.5],
  ['warning', 'warningContainer', 4.5],
  ['inverseText', 'inverseSurface', 4.5],
  ['inverseAccent', 'inverseSurface', 4.5],
  ['borderStrong', 'background', 3],
  ['borderStrong', 'surface', 3],
];

describe('color contrast (03 §2-2) [USA-22]', () => {
  it.each(['light', 'dark'] as const)('%s theme meets WCAG AA for every pair', (scheme) => {
    const c = Colors[scheme];
    for (const [fg, bg, min] of PAIRS) {
      expect({ pair: `${fg}/${bg}`, ok: contrast(c[fg], c[bg]) >= min }).toEqual({ pair: `${fg}/${bg}`, ok: true });
    }
  });

  it('light accent is the corrected #1B63D9 (was #1F6FEB, 4.21:1 on surface)', () => {
    expect(Colors.light.accent).toBe('#1B63D9');
    expect(contrast(Colors.light.accent, Colors.light.surface)).toBeCloseTo(4.98, 1);
  });

  it('route type badges: per-type text color ≥ 4.5:1, gray is #6B6B6B (03 §2-3)', () => {
    for (const [type, { bg, fg }] of Object.entries(RouteTypeColor)) {
      expect({ type, ok: contrast(fg, bg) >= 4.5 }).toEqual({ type, ok: true });
    }
    expect(RouteTypeColor.other.bg).toBe('#6B6B6B');
    expect(RouteTypeColor.circular.fg).toBe('#111418');
  });

  it.each(['light', 'dark'] as const)('%s congestion icon colors ≥ 3:1 on background and surface (03 §2-4)', (scheme) => {
    for (const color of Object.values(CongestionColor[scheme])) {
      expect(contrast(color, Colors[scheme].background)).toBeGreaterThanOrEqual(3);
      expect(contrast(color, Colors[scheme].surface)).toBeGreaterThanOrEqual(3);
    }
  });
});
