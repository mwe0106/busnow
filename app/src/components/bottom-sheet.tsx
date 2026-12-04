import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Elevation, Radius, Spacing, useScheme, usePalette } from '@/constants/theme';
import { useReducedMotion } from '@/lib/use-reduced-motion';

import { HeaderIconButton } from './header-icon-button';
import { AppText } from './text';

type Props = {
  visible: boolean;
  title: string;
  subtitle?: string;
  /** Screen-reader label of the title (e.g. with the route number, 03 §10-4). */
  titleA11yLabel?: string;
  /** Content between the title and the body (e.g. the route context block). */
  context?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  testID?: string;
  closeTestID?: string;
};

/**
 * Modal bottom sheet (03 §3-6): scrim, close button (48), back button and scrim tap close it.
 * Slides normally; appears instantly when reduce motion is on.
 */
export function BottomSheet({
  visible,
  title,
  subtitle,
  titleA11yLabel,
  context,
  onClose,
  children,
  testID,
  closeTestID,
}: Props) {
  const { t } = useTranslation();
  const palette = usePalette();
  const scheme = useScheme();
  const reducedMotion = useReducedMotion();
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible={visible}
      transparent
      animationType={reducedMotion ? 'none' : 'slide'}
      onRequestClose={onClose}
      statusBarTranslucent>
      <View style={styles.root}>
        <Pressable
          style={[StyleSheet.absoluteFill, { backgroundColor: palette.scrim }]}
          onPress={onClose}
          accessible={false}
          importantForAccessibility="no"
        />
        <View
          testID={testID}
          accessibilityViewIsModal
          style={[
            styles.sheet,
            {
              backgroundColor: scheme === 'dark' ? palette.surface : palette.background,
              paddingBottom: insets.bottom + Spacing.lg,
              borderColor: palette.border,
            },
            scheme === 'dark' ? styles.darkBorder : Elevation,
          ]}>
          <View style={[styles.handle, { backgroundColor: palette.borderStrong }]} importantForAccessibility="no" />
          <View style={styles.header}>
            <View style={styles.titles}>
              <AppText variant="titleMedium" accessibilityRole="header" accessibilityLabel={titleA11yLabel}>
                {title}
              </AppText>
              {subtitle ? (
                <AppText variant="bodyMedium" color="textSecondary">
                  {subtitle}
                </AppText>
              ) : null}
            </View>
            <HeaderIconButton icon="close" label={t('common.close')} onPress={onClose} testID={closeTestID} />
          </View>
          {context ? <View style={styles.context}>{context}</View> : null}
          <View style={[styles.divider, { backgroundColor: palette.border }]} />
          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '90%',
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
  },
  darkBorder: { borderWidth: 1 },
  handle: { alignSelf: 'center', width: 32, minHeight: 4, borderRadius: 2, marginTop: Spacing.sm },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingStart: Spacing.lg,
    paddingEnd: Spacing.sm,
    paddingVertical: Spacing.sm,
    gap: Spacing.sm,
  },
  titles: { flex: 1, gap: Spacing.xs },
  context: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.md },
  divider: { height: StyleSheet.hairlineWidth },
  body: { padding: Spacing.lg, gap: Spacing.md },
});
