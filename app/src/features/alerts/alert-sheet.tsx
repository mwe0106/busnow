import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { ApiError, type ApiErrorCode } from '@/api/client';
import type { RouteType } from '@/api/types';
import { RouteTypeBadge } from '@/components/badges';
import { BottomSheet } from '@/components/bottom-sheet';
import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { useSnackbar } from '@/components/snackbar';
import { AppText } from '@/components/text';
import { ALERT_MINUTE_CHOICES, type AlertMinutes, DEFAULT_ALERT_MINUTES } from '@/constants/config';
import { Radius, Spacing, usePalette } from '@/constants/theme';

import { cancelAlert, registerAlert } from './alert-service';
import type { LocalAlert } from './alerts-store';

type Props = {
  visible: boolean;
  onClose: () => void;
  routeId: string;
  routeName: string;
  stopId: string;
  stopSeq: number;
  stopName: string;
  arsId: string | null;
  /** First bus eta from the latest arrivals response, for the "too soon" message (EX-10). */
  lastEtaSeconds: number | null;
  /** Called after a 409 duplicate so the screen can re-sync the alert list. */
  onDuplicate?: () => void;
  /** Route type and direction for the route context block (03 §10-4). */
  routeType: RouteType;
  direction?: string | null;
  /**
   * Opened from a row whose alert is already on (S08): show "Alert on · N min" with Turn off / Close
   * instead of the choices, so one tap never turns an alert off (01 §4 S08).
   */
  activeAlert?: LocalAlert | null;
};

/** S05: choose 1/3/5/10 minutes (default 3) and register (03 §4 S05, 05 §2-4). */
export function AlertSheet(props: Props) {
  const { t } = useTranslation();
  const palette = usePalette();
  const snackbar = useSnackbar();
  const [minutes, setMinutes] = useState<AlertMinutes>(DEFAULT_ALERT_MINUTES);
  const [submitting, setSubmitting] = useState(false);
  const [denied, setDenied] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const close = () => {
    setErrorText(null);
    setDenied(false);
    props.onClose();
  };

  const refusalText = (code: ApiErrorCode): string => {
    switch (code) {
      case 'ALERT_TOO_SOON': {
        const eta = props.lastEtaSeconds;
        return eta != null && eta >= 60
          ? t('alert.tooSoon', { min: Math.floor(eta / 60) })
          : t('alert.tooSoonNoEta');
      }
      case 'ALERT_NOT_IN_SERVICE':
        return t('alert.notInService');
      case 'ALERT_LIMIT':
        return t('alert.limit');
      case 'ALERT_DUPLICATE':
        return t('alert.duplicate');
      case 'NETWORK':
      case 'TIMEOUT':
        return t(`error.${code}`);
      default:
        return t('alert.failed');
    }
  };

  const submit = async () => {
    if (submitting) return;
    setSubmitting(true);
    setErrorText(null);
    try {
      const outcome = await registerAlert(t, {
        routeId: props.routeId,
        stopId: props.stopId,
        stopSeq: props.stopSeq,
        minutes,
      });
      if (outcome.kind === 'permissionDenied') {
        setDenied(true);
      } else if (outcome.kind === 'refused') {
        setErrorText(refusalText(outcome.code));
        if (outcome.code === 'ALERT_DUPLICATE') props.onDuplicate?.();
      } else {
        close();
        snackbar.show(t('alert.scheduled', { min: minutes }));
      }
    } catch {
      setErrorText(t('alert.failed'));
    } finally {
      setSubmitting(false);
    }
  };

  const [turningOff, setTurningOff] = useState(false);
  const turnOff = async (item: LocalAlert) => {
    if (turningOff) return;
    setTurningOff(true);
    setErrorText(null);
    try {
      await cancelAlert(item);
      close();
      snackbar.show(t('alert.cancelled'));
    } catch (error) {
      setErrorText(t(`error.${error instanceof ApiError ? error.code : 'UNKNOWN'}`));
    } finally {
      setTurningOff(false);
    }
  };

  // Route context block (03 §10-4): which route and stop this alert is for, read before choosing.
  const stopLine = [
    props.stopName,
    props.arsId ? t('route.arsLabel', { ars: props.arsId }) : t('stopInfo.arsLabelNone'),
  ].join(t('common.separator'));
  const context = (
    <View
      testID="alert-sheet-context"
      style={[styles.context, { backgroundColor: palette.surface }]}
      accessible
      accessibilityLabel={[
        t('board.a11yRoute', { name: props.routeName, type: t(`routeType.${props.routeType}`) }),
        props.direction ? t('route.toward', { name: props.direction }) : null,
        stopLine,
      ]
        .filter(Boolean)
        .join(', ')}>
      <View style={styles.contextRow}>
        <AppText variant="titleLarge">{props.routeName}</AppText>
        <RouteTypeBadge type={props.routeType} />
        {props.direction ? (
          <AppText variant="bodyMedium" color="textSecondary">
            {t('route.toward', { name: props.direction })}
          </AppText>
        ) : null}
      </View>
      <AppText variant="bodyMedium" color="textSecondary">
        {stopLine}
      </AppText>
    </View>
  );
  const on = props.activeAlert ?? null;
  const title = denied ? t('alert.permissionOff') : on ? t('board.sheetOnTitle', { name: props.routeName }) : t('alert.sheetTitle');

  return (
    <BottomSheet
      visible={props.visible}
      title={title}
      titleA11yLabel={denied || on ? undefined : t('board.sheetTitleA11y', { name: props.routeName })}
      context={context}
      onClose={close}
      testID="alert-sheet"
      closeTestID="alert-sheet-close">
      {on ? (
        <View style={styles.gap}>
          <View style={styles.onRow} accessible>
            <Icon name="bell" size={20} color={palette.success} />
            <AppText variant="bodyLarge" style={styles.flex}>
              {t('alert.on', { min: on.alert.minutes_before })}
            </AppText>
          </View>
          {errorText ? (
            <View style={styles.errorRow} testID="alert-error" accessible accessibilityLiveRegion="polite">
              <Icon name="warning" size={20} color={palette.danger} />
              <AppText variant="bodyMedium" style={styles.flex}>
                {errorText}
              </AppText>
            </View>
          ) : null}
          <Button
            testID="alert-sheet-cancel"
            variant="outlined"
            fullWidth
            label={t('alert.cancel')}
            loading={turningOff}
            onPress={() => void turnOff(on)}
          />
          <Button testID="alert-sheet-dismiss" variant="text" fullWidth label={t('board.dismiss')} onPress={close} />
        </View>
      ) : denied ? (
        <View style={styles.gap}>
          <AppText variant="bodyLarge" accessibilityLiveRegion="polite">
            {t('alert.permissionOffBody')}
          </AppText>
          <Button
            testID="alert-open-settings"
            label={t('alert.openSettings')}
            onPress={() => void Linking.openSettings()}
            fullWidth
          />
        </View>
      ) : (
        <>
          <View accessibilityRole="radiogroup" accessibilityLabel={t('alert.sheetTitle')}>
            {ALERT_MINUTE_CHOICES.map((value) => {
              const checked = value === minutes;
              return (
                <Pressable
                  key={value}
                  testID={`alert-minutes-${value}`}
                  accessibilityRole="radio"
                  accessibilityLabel={t('alert.minutes', { count: value })}
                  accessibilityState={{ checked }}
                  onPress={() => setMinutes(value)}
                  style={styles.radioRow}>
                  <View
                    style={[styles.radio, { borderColor: checked ? palette.accent : palette.borderStrong }]}
                    importantForAccessibility="no-hide-descendants">
                    {checked ? <View style={[styles.radioDot, { backgroundColor: palette.accent }]} /> : null}
                  </View>
                  <AppText variant="bodyLarge" style={styles.flex}>
                    {t('alert.minutes', { count: value })}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
          {errorText ? (
            <View style={styles.errorRow} testID="alert-error" accessible accessibilityLiveRegion="polite">
              <Icon name="warning" size={20} color={palette.danger} />
              <AppText variant="bodyMedium" style={styles.flex}>
                {errorText}
              </AppText>
            </View>
          ) : null}
          <Button
            testID="alert-submit"
            label={submitting ? t('alert.submitting') : t('alert.submit')}
            loading={submitting}
            onPress={() => void submit()}
            fullWidth
          />
        </>
      )}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  gap: { gap: Spacing.md },
  flex: { flex: 1 },
  radioRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, minHeight: 56 },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  errorRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  onRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 48 },
  context: { borderRadius: Radius.md, padding: Spacing.md, gap: Spacing.xs },
  contextRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.sm },
});
