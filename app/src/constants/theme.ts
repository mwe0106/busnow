/**
 * Design tokens (docs/03_디자인.md §2). Screens and components use these names only — no HEX
 * values outside this file. Contrast ratios are verified by constants/__tests__/contrast.test.ts.
 */
import { Platform, useColorScheme, type ViewStyle } from 'react-native';

import type { Congestion, RouteType } from '@/api/types';

export const Colors = {
  light: {
    background: '#FFFFFF',
    surface: '#F3F4F6',
    text: '#111418',
    textSecondary: '#5B636E',
    border: '#E2E4E8',
    borderStrong: '#757D88',
    accent: '#1B63D9',
    accentPressed: '#1550B4',
    accentContainer: '#E6EFFD',
    onAccent: '#FFFFFF',
    danger: '#C62828',
    dangerContainer: '#FDECEC',
    success: '#1B7F3B',
    warning: '#8A5300',
    warningContainer: '#FFF4E0',
    inverseSurface: '#2B2F36',
    inverseText: '#F2F4F7',
    inverseAccent: '#8AB8FF',
    scrim: 'rgba(0,0,0,0.32)',
  },
  dark: {
    background: '#0E1013',
    surface: '#1B1E23',
    text: '#F2F4F7',
    textSecondary: '#A3AAB5',
    border: '#2B2F36',
    borderStrong: '#6B7380',
    accent: '#5B9BFF',
    accentPressed: '#8AB8FF',
    accentContainer: '#1A2B47',
    onAccent: '#0E1013',
    danger: '#FF6B6B',
    dangerContainer: '#3D1616',
    success: '#4CC38A',
    warning: '#F2B84B',
    warningContainer: '#3A2A0A',
    inverseSurface: '#E2E4E8',
    inverseText: '#111418',
    inverseAccent: '#1550B4',
    scrim: 'rgba(0,0,0,0.60)',
  },
} as const;

export type ColorName = keyof (typeof Colors)['light'];
export type Palette = Record<ColorName, string>;
export type Scheme = 'light' | 'dark';

export function usePalette(): Palette {
  return useColorScheme() === 'dark' ? Colors.dark : Colors.light;
}

export function useScheme(): Scheme {
  return useColorScheme() === 'dark' ? 'dark' : 'light';
}

/** Seoul bus livery colors; badge text color is chosen per type for 4.5:1 (03 §2-3). */
export const RouteTypeColor: Record<RouteType, { bg: string; fg: string }> = {
  trunk: { bg: '#3D5BAB', fg: '#FFFFFF' },
  branch: { bg: '#53B332', fg: '#111418' },
  circular: { bg: '#F2B70A', fg: '#111418' },
  express: { bg: '#E60012', fg: '#FFFFFF' },
  village: { bg: '#53B332', fg: '#111418' },
  airport: { bg: '#00A0E9', fg: '#111418' },
  night: { bg: '#26357A', fg: '#FFFFFF' },
  incheon: { bg: '#6B6B6B', fg: '#FFFFFF' },
  gyeonggi: { bg: '#6B6B6B', fg: '#FFFFFF' },
  other: { bg: '#6B6B6B', fg: '#FFFFFF' },
};

/** Congestion icon colors (03 §2-4). The label text always uses `text`. */
export const CongestionColor: Record<Scheme, Record<Congestion, string>> = {
  light: {
    relaxed: '#1B7F3B',
    normal: '#1B63D9',
    crowded: '#B45309',
    very_crowded: '#C62828',
    unknown: '#6B7280',
  },
  dark: {
    relaxed: '#4CC38A',
    normal: '#5B9BFF',
    crowded: '#F59E0B',
    very_crowded: '#FF6B6B',
    unknown: '#9AA1AC',
  },
};

/** Filled bars out of 4 per congestion level (shape, not only color). */
export const CongestionBars: Record<Congestion, number> = {
  relaxed: 1,
  normal: 2,
  crowded: 3,
  very_crowded: 4,
  unknown: 0,
};

type TextStyleToken = { fontSize: number; lineHeight: number; fontWeight: '400' | '600' | '700' };

export const Typography = {
  display: { fontSize: 28, lineHeight: 36, fontWeight: '700' },
  titleLarge: { fontSize: 22, lineHeight: 28, fontWeight: '700' },
  titleMedium: { fontSize: 16, lineHeight: 24, fontWeight: '600' },
  bodyLarge: { fontSize: Platform.OS === 'ios' ? 17 : 16, lineHeight: 24, fontWeight: '400' },
  bodyMedium: { fontSize: 14, lineHeight: 20, fontWeight: '400' },
  labelLarge: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
  labelMedium: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
  bodySmall: { fontSize: 12, lineHeight: 16, fontWeight: '400' },
} satisfies Record<string, TextStyleToken>;

export type TypographyVariant = keyof typeof Typography;

export const Spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const Radius = { sm: 4, md: 8, lg: 12, xl: 16, full: 9999 } as const;

/** Only bottom sheets and snackbars cast a shadow (03 §2-6). */
export const Elevation: ViewStyle =
  Platform.select<ViewStyle>({
    android: { elevation: 6 },
    default: { shadowColor: '#000000', shadowOpacity: 0.15, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
  }) ?? {};

/** M3 disabled content opacity. Never applied to text that explains why it is disabled. */
export const DISABLED_OPACITY = 0.38;

/** Minimum touch target in dp (NFR-07). */
export const TOUCH_TARGET = 48;
