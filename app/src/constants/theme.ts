import { useColorScheme } from 'react-native';

import type { RouteType } from '@/api/types';

export const Colors = {
  light: {
    text: '#111418',
    textSecondary: '#5B636E',
    background: '#FFFFFF',
    surface: '#F3F4F6',
    border: '#E2E4E8',
    accent: '#1F6FEB',
    danger: '#C62828',
  },
  dark: {
    text: '#F2F4F7',
    textSecondary: '#A3AAB5',
    background: '#0E1013',
    surface: '#1B1E23',
    border: '#2B2F36',
    accent: '#5B9BFF',
    danger: '#FF6B6B',
  },
} as const;

export type Palette = Record<keyof (typeof Colors)['light'], string>;

export function usePalette(): Palette {
  return useColorScheme() === 'dark' ? Colors.dark : Colors.light;
}

/** Seoul city bus livery colors, used for route badges. */
export const RouteTypeColor: Record<RouteType, string> = {
  trunk: '#3D5BAB',
  branch: '#53B332',
  circular: '#F2B70A',
  express: '#E60012',
  village: '#53B332',
  airport: '#00A0E9',
  incheon: '#7A7A7A',
  gyeonggi: '#7A7A7A',
  other: '#7A7A7A',
};

export const Spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;
