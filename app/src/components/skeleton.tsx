import { StyleSheet, View } from 'react-native';

import { Radius, Spacing, usePalette } from '@/constants/theme';

/** Static skeleton rows (no shimmer — 03 §3-5, §7). */
export function SkeletonRows({ count = 6, lines = 2 }: { count?: number; lines?: number }) {
  const palette = usePalette();
  return (
    <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={[styles.row, { borderBottomColor: palette.border }]}>
          {Array.from({ length: lines }, (_, j) => (
            <View
              key={j}
              style={[styles.block, { backgroundColor: palette.surface, width: j === 0 ? '40%' : '75%' }]}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    gap: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  block: { minHeight: 14, borderRadius: Radius.sm },
});
