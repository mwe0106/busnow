import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { AppText } from '@/components/text';
import { Spacing, usePalette } from '@/constants/theme';

/** M3 two-line list item, min height 72 (03 §4 S04). Pressable only when `onPress` is given. */
export function ListItem({
  title,
  value,
  onPress,
  testID,
  children,
}: {
  title: string;
  value?: string;
  onPress?: () => void;
  testID?: string;
  children?: ReactNode;
}) {
  const palette = usePalette();
  const body = (
    <View style={styles.texts}>
      <AppText variant="bodyLarge">{title}</AppText>
      {value ? (
        <AppText variant="bodyMedium" color="textSecondary">
          {value}
        </AppText>
      ) : null}
    </View>
  );
  return (
    <View style={[styles.item, { borderBottomColor: palette.border }]} testID={testID}>
      {onPress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={value ? `${title}, ${value}` : title}
          onPress={onPress}
          style={styles.row}>
          {body}
          <Icon name="chevronRight" size={24} color={palette.textSecondary} />
        </Pressable>
      ) : (
        <View style={styles.row} accessible accessibilityRole="text" accessibilityLabel={value ? `${title}, ${value}` : title}>
          {body}
        </View>
      )}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  item: { borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: Spacing.lg, paddingBottom: Spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 72, gap: Spacing.sm },
  texts: { flex: 1, gap: 2 },
});
