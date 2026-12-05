import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { errorCodeOf } from '@/api/client';
import { Radius, Spacing, usePalette } from '@/constants/theme';

import { Button } from './button';
import { Icon, type IconName } from './icon';
import { SkeletonRows } from './skeleton';
import { AppText } from './text';

type Props =
  | { kind: 'loading' }
  | { kind: 'skeleton'; rows?: number }
  | { kind: 'message'; text: string; testID?: string }
  | {
      kind: 'empty';
      title: string;
      description?: string;
      action?: { label: string; onPress: () => void; testID?: string; hint?: string; icon?: IconName };
      /** The empty state is the answer to something the user just did (e.g. a search) → read it (07 F-F02). */
      announce?: boolean;
    }
  | { kind: 'error'; error: unknown; onRetry: () => void; secondary?: { label: string; onPress: () => void } }
  | { kind: 'offline'; onRetry: () => void }
  | { kind: 'waking' }
  | { kind: 'not-found'; text: string; onGoHome: () => void };

/** Loading / empty / error / waking / offline / not-found block shared by every screen (03 §3-5). */
export function StateView(props: Props) {
  const { t } = useTranslation();
  const palette = usePalette();

  switch (props.kind) {
    case 'loading':
      return (
        <View
          style={styles.center}
          testID="state-loading"
          accessible
          accessibilityLabel={t('common.loading')}
          accessibilityState={{ busy: true }}>
          <ActivityIndicator color={palette.accent} />
        </View>
      );
    case 'skeleton':
      return (
        <View testID="state-loading" accessible accessibilityLabel={t('common.loading')} accessibilityState={{ busy: true }}>
          <SkeletonRows count={props.rows ?? 6} />
        </View>
      );
    case 'message':
      return (
        <View style={styles.center} testID={props.testID}>
          <AppText variant="bodyMedium" color="textSecondary" style={styles.text}>
            {props.text}
          </AppText>
        </View>
      );
    case 'empty':
      return (
        <View style={styles.center} testID="state-empty">
          <View accessible accessibilityLiveRegion={props.announce ? 'polite' : undefined}>
            <AppText variant="titleMedium" style={styles.text}>
              {props.title}
            </AppText>
            {props.description ? (
              <AppText variant="bodyMedium" color="textSecondary" style={styles.text}>
                {props.description}
              </AppText>
            ) : null}
          </View>
          {props.action ? (
            <Button
              variant="outlined"
              label={props.action.label}
              onPress={props.action.onPress}
              testID={props.action.testID}
              hint={props.action.hint}
              icon={props.action.icon}
            />
          ) : null}
        </View>
      );
    case 'waking':
      return (
        <View style={styles.center} testID="state-waking">
          <ActivityIndicator color={palette.accent} />
          <View accessible accessibilityLiveRegion="polite">
            <AppText variant="titleMedium" style={styles.text}>
              {t('state.waking')}
            </AppText>
            <AppText variant="bodyMedium" color="textSecondary" style={styles.text}>
              {t('state.wakingSub')}
            </AppText>
          </View>
          <View
            style={[styles.progressTrack, { backgroundColor: palette.surface }]}
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden>
            <View style={[styles.progressBar, { backgroundColor: palette.accent }]} />
          </View>
        </View>
      );
    case 'offline':
      return (
        <View style={styles.center} testID="state-offline">
          <Icon name="cloudOff" size={48} color={palette.textSecondary} />
          <AppText variant="titleMedium" style={styles.text} accessibilityLiveRegion="polite">
            {t('state.offline')}
          </AppText>
          <Button testID="retry-button" label={t('common.retry')} onPress={props.onRetry} />
        </View>
      );
    case 'not-found':
      return (
        <View style={styles.center} testID="state-not-found">
          <Icon name="warning" size={48} color={palette.danger} />
          <AppText variant="titleMedium" style={styles.text} accessibilityLiveRegion="polite">
            {props.text}
          </AppText>
          <Button testID="go-home-button" variant="outlined" label={t('common.goHome')} onPress={props.onGoHome} />
        </View>
      );
    case 'error': {
      const code = errorCodeOf(props.error);
      return (
        <View style={styles.center} testID="state-error">
          <Icon name="warning" size={48} color={palette.danger} />
          <AppText variant="bodyLarge" style={styles.text} accessibilityLiveRegion="polite" testID="error-message">
            {t(`error.${code}`, { defaultValue: t('error.UNKNOWN') })}
          </AppText>
          <Button testID="retry-button" label={t('common.retry')} onPress={props.onRetry} />
          {props.secondary ? (
            <Button variant="outlined" label={props.secondary.label} onPress={props.secondary.onPress} />
          ) : null}
        </View>
      );
    }
  }
}

const styles = StyleSheet.create({
  center: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.xxl,
    paddingHorizontal: Spacing.lg,
    gap: Spacing.md,
    maxWidth: 400,
    alignSelf: 'center',
    width: '100%',
  },
  text: { textAlign: 'center' },
  progressTrack: { alignSelf: 'stretch', minHeight: 4, borderRadius: Radius.full, overflow: 'hidden' },
  progressBar: { width: '40%', minHeight: 4 },
});
