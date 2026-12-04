import { Pressable, StyleSheet } from 'react-native';

import { TOUCH_TARGET, usePalette } from '@/constants/theme';

import { Icon, type IconName } from './icon';

/** 24 dp icon in a 48×48 touch target with a required label (03 §3-9). */
export function HeaderIconButton({
  icon,
  label,
  onPress,
  color,
  testID,
  role = 'button',
  checked,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  color?: string;
  testID?: string;
  role?: 'button' | 'togglebutton';
  checked?: boolean;
}) {
  const palette = usePalette();
  return (
    <Pressable
      testID={testID}
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={role === 'togglebutton' ? { checked: !!checked } : undefined}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.button, pressed && { backgroundColor: palette.surface }]}>
      <Icon name={icon} size={24} color={color ?? palette.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minWidth: TOUCH_TARGET,
    minHeight: TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: TOUCH_TARGET / 2,
  },
});
