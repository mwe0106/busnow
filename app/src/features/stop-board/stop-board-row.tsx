import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { type HostInstance, Pressable, StyleSheet, View } from 'react-native';

import { safeRouteType, type StopBoardRow as Row } from '@/api/types';
import { LastBusBadge, RouteTypeBadge, StaleBadge } from '@/components/badges';
import { Icon } from '@/components/icon';
import { AppText } from '@/components/text';
import { DISABLED_OPACITY, Spacing, TOUCH_TARGET, usePalette } from '@/constants/theme';
import { describeArrival } from '@/features/stop-arrivals/format-arrival';

import {
  type AlertBlock,
  alertBlockReason,
  directionText,
  nextText,
  rowLabel,
  type RowKind,
  rowSignature,
  rowStatusText,
} from './board-model';

type Props = {
  row: Row;
  kind: RowKind;
  /** Minutes of the active alert on this (route, seq), or null. */
  alertMinutes: number | null;
  /** Offline / refresh failed / older than 45 s → "outdated" badge on running rows (03 H22). */
  stale: boolean;
  block: AlertBlock;
  onOpenRoute: (row: Row) => void;
  onOpenAlert: (row: Row) => void;
  /** Keeps the bell node per row so focus can return to it when the sheet closes (03 §10-4). */
  registerBell?: (key: string, node: HostInstance | null) => void;
};

/**
 * S08 route row (03 §10-3-3): two separate touch targets — the move area (left, ≥72 high, → S02)
 * and the 48×48 bell (right, top-aligned), with an 8 + 1 + 8 gap. No live region (03 §10-5).
 */
function StopBoardRowView({ row, kind, alertMinutes, stale, block, onOpenRoute, onOpenAlert, registerBell }: Props) {
  const { t } = useTranslation();
  const palette = usePalette();
  const type = safeRouteType(row.route.type);
  const id = `${row.route.id}-${row.stop_seq}`;
  const direction = directionText(t, row.direction);
  const disabledReason = alertBlockReason(t, block);
  const statusText = rowStatusText(t, row, kind);
  const first = kind === 'running' ? row.first : null;
  const firstText = first ? describeArrival(t, first) : null;

  return (
    <View style={[styles.row, { borderBottomColor: palette.border }]}>
      <Pressable
        testID={`board-row-${id}`}
        accessibilityRole="button"
        accessibilityLabel={rowLabel(t, row, kind, { alertMinutes, stale })}
        accessibilityHint={t('board.rowHint')}
        onPress={() => onOpenRoute(row)}
        android_ripple={{ color: palette.text, foreground: true }}
        style={({ pressed }) => [styles.move, pressed && { backgroundColor: palette.surface }]}>
        <View style={styles.wrap}>
          <AppText variant="titleLarge">{row.route.name}</AppText>
          <RouteTypeBadge type={type} />
          {direction ? (
            <AppText variant="bodyMedium" color="textSecondary" numberOfLines={2} style={styles.shrink}>
              {direction}
            </AppText>
          ) : null}
        </View>
        {first && firstText ? (
          <>
            <View style={styles.wrap}>
              <AppText variant="titleLarge" tabular>
                {firstText.main}
              </AppText>
              {firstText.stops ? (
                <AppText variant="bodyMedium" tabular>
                  {`${t('common.separator').trimStart()}${firstText.stops}`}
                </AppText>
              ) : null}
              {first.is_last_bus ? <LastBusBadge /> : null}
              {stale ? <StaleBadge /> : null}
            </View>
            <AppText variant="bodyMedium" color="textSecondary" tabular>
              {nextText(t, first, row.second)}
            </AppText>
          </>
        ) : statusText ? (
          <View style={styles.wrap}>
            <Icon
              name={kind === 'error' ? 'warning' : 'schedule'}
              size={16}
              color={kind === 'error' ? palette.danger : palette.textSecondary}
            />
            <AppText variant="bodyMedium" color={kind === 'error' ? 'text' : 'textSecondary'} style={styles.shrink}>
              {statusText}
            </AppText>
          </View>
        ) : null}
        {alertMinutes !== null ? (
          <View style={styles.wrap} testID={`board-row-alert-on-${id}`}>
            <Icon name="bell" size={16} color={palette.success} />
            <AppText variant="bodyMedium">{t('board.alertOn', { min: alertMinutes })}</AppText>
          </View>
        ) : null}
      </Pressable>
      <View style={[styles.divider, { backgroundColor: palette.border }]} importantForAccessibility="no" />
      <Pressable
        ref={(node) => registerBell?.(`${row.route.id}:${row.stop_seq}`, node)}
        testID={`board-alert-${id}`}
        accessibilityRole="button"
        accessibilityLabel={
          alertMinutes !== null
            ? t('board.alertButtonOn', { name: row.route.name, min: alertMinutes })
            : t('board.alertButton', { name: row.route.name })
        }
        accessibilityHint={disabledReason ?? (alertMinutes !== null ? t('board.alertHintOn') : undefined)}
        // Disabled bells stay focusable so the reason is read (03 §10-3-4); presses are ignored.
        accessibilityState={{ disabled: !!block }}
        onPress={() => {
          if (!block) onOpenAlert(row);
        }}
        android_ripple={{ color: palette.text, borderless: true, radius: TOUCH_TARGET / 2 }}
        style={[styles.bell, block ? { opacity: DISABLED_OPACITY } : null]}>
        <Icon name="bell" size={24} color={alertMinutes !== null ? palette.success : palette.text} />
      </Pressable>
    </View>
  );
}

/** Re-render only when what the row draws changed (NFR-21). */
export const StopBoardRow = memo(
  StopBoardRowView,
  (a, b) =>
    a.onOpenRoute === b.onOpenRoute &&
    a.onOpenAlert === b.onOpenAlert &&
    a.registerBell === b.registerBell &&
    rowSignature(a.row, a.kind, a) === rowSignature(b.row, b.kind, b),
);

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'stretch',
    paddingEnd: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  move: {
    flex: 1,
    minHeight: 72,
    paddingStart: Spacing.lg,
    paddingEnd: Spacing.sm,
    paddingVertical: Spacing.md,
    gap: Spacing.xs,
  },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.sm },
  shrink: { flexShrink: 1 },
  divider: { width: 1, marginVertical: Spacing.md, marginEnd: Spacing.sm },
  bell: {
    width: TOUCH_TARGET,
    minHeight: TOUCH_TARGET,
    height: TOUCH_TARGET,
    marginTop: Spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
