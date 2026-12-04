import { Pressable, StyleSheet, View } from 'react-native';

import { DISABLED_OPACITY, Radius, TOUCH_TARGET, usePalette } from '@/constants/theme';

import { Icon } from './icon';
import { AppText } from './text';

type Option<T extends string> = { value: T; label: string; a11yLabel: string; testID: string };

/** Two-way segmented tabs (03 §3-7): selected = check icon + bold + container color. */
export function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
  disabled,
}: {
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  const palette = usePalette();
  return (
    <View
      accessibilityRole="tablist"
      style={[styles.container, { borderColor: palette.borderStrong }, disabled && { opacity: DISABLED_OPACITY }]}>
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            testID={option.testID}
            accessibilityRole="tab"
            accessibilityLabel={option.a11yLabel}
            accessibilityState={{ selected, disabled: !!disabled }}
            disabled={disabled}
            onPress={() => onChange(option.value)}
            style={[
              styles.segment,
              index > 0 && { borderStartWidth: 1, borderStartColor: palette.borderStrong },
              selected && { backgroundColor: palette.accentContainer },
            ]}>
            {selected ? <Icon name="check" size={18} color={palette.text} /> : null}
            <AppText variant="labelLarge" style={[styles.label, { fontWeight: selected ? '600' : '400' }]}>
              {option.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flexDirection: 'row', borderWidth: 1, borderRadius: Radius.full, overflow: 'hidden' },
  segment: {
    flex: 1,
    minHeight: TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 12,
  },
  label: { textAlign: 'center', flexShrink: 1 },
});
