import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { DISABLED_OPACITY, Radius, Spacing, TOUCH_TARGET, usePalette } from '@/constants/theme';

import { Icon, type IconName } from './icon';
import { AppText } from './text';

type Variant = 'filled' | 'outlined' | 'text' | 'dangerText';

type Props = {
  label: string;
  onPress: () => void;
  variant?: Variant;
  icon?: IconName;
  disabled?: boolean;
  /** Why it is disabled; read by screen readers (03 §3-1). Show the same reason as visible text nearby. */
  disabledReason?: string;
  loading?: boolean;
  /** Screen-reader hint for an enabled button (e.g. "Switches to the Stops tab"). */
  hint?: string;
  testID?: string;
  fullWidth?: boolean;
};

/** Buttons per 03 §3-1: min height 48, text wraps (no ellipsis), label = visible text. */
export function Button({
  label,
  onPress,
  variant = 'filled',
  icon,
  disabled,
  disabledReason,
  loading,
  hint,
  testID,
  fullWidth,
}: Props) {
  const palette = usePalette();
  const inactive = disabled || loading;
  const fg =
    variant === 'filled' ? palette.onAccent : variant === 'dangerText' ? palette.danger : palette.accent;

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={disabled ? disabledReason : hint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      onPress={onPress}
      android_ripple={{ color: palette.text, foreground: true }}
      style={({ pressed }) => [
        styles.base,
        fullWidth && styles.fullWidth,
        variant === 'filled' && { backgroundColor: pressed ? palette.accentPressed : palette.accent },
        variant === 'outlined' && { borderWidth: 1, borderColor: palette.borderStrong },
        (variant === 'text' || variant === 'dangerText') && styles.text,
        pressed && variant !== 'filled' && { backgroundColor: palette.surface },
        inactive && { opacity: DISABLED_OPACITY },
      ]}>
      <View style={styles.content}>
        {loading ? <ActivityIndicator size="small" color={fg} /> : null}
        {icon && !loading ? <Icon name={icon} size={20} color={fg} /> : null}
        <AppText variant="labelLarge" style={[styles.label, { color: fg }]}>
          {label}
        </AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: TOUCH_TARGET,
    minWidth: TOUCH_TARGET,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullWidth: { alignSelf: 'stretch' },
  text: { paddingHorizontal: Spacing.md },
  content: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexShrink: 1 },
  label: { textAlign: 'center', flexShrink: 1 },
});
